// oxlint-disable effecttsgo/node-builtin-import -- enforce execFile's output bound and O_NOFOLLOW on the opened document.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import { ScholarLibraryError, ScholarNote, type ScholarUpdate } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const decodeNotes = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(ScholarNote)));
const decodeShared = Schema.decodeSync(
  Schema.fromJsonString(
    Schema.Array(
      Schema.Struct({
        id: Schema.String.check(Schema.isUUID()),
        title: Schema.String,
        section: Schema.String,
        labels: Schema.Array(Schema.String),
        published: Schema.String,
      }),
    ),
  ),
);
const decodeConfig = Schema.decodeSync(
  Schema.fromJsonString(
    Schema.Struct({ home: Schema.String, ledger: Schema.optional(Schema.NullOr(Schema.String)) }),
  ),
);
const run = NodeUtil.promisify(NodeChildProcess.execFile);
const limit = 2 * 1024 * 1024;

async function readDocument(id: string, shared: boolean, signal: AbortSignal) {
  const { stdout } = await run("scholar", ["config"], {
    encoding: "utf8",
    signal,
    timeout: 8000,
    maxBuffer: limit,
  });
  const config = decodeConfig(stdout);
  const root = shared ? config.ledger : config.home;
  if (!root || !NodePath.isAbsolute(root)) throw new Error("Invalid Scholar root");
  const home = await NodeFSP.realpath(root);
  const directory = shared ? home : NodePath.join(home, "studies", id);
  if ((await NodeFSP.realpath(directory)) !== directory) throw new Error("Invalid study directory");
  const { constants } = NodeFS;
  const file = await NodeFSP.open(
    NodePath.join(directory, shared ? `${id}.html` : "index.html"),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit)
      throw new Error("Invalid study document");
    return await file.readFile("utf8");
  } finally {
    await file.close();
  }
}

class ScholarLedger extends Context.Service<
  ScholarLedger,
  {
    readonly update: (input: typeof ScholarUpdate.Type) => Effect.Effect<void, ScholarLibraryError>;
    readonly library: (
      id?: string,
      shared?: boolean,
    ) => Effect.Effect<
      {
        readonly notes: ReadonlyArray<typeof ScholarNote.Type>;
        readonly html: string | null;
      },
      ScholarLibraryError
    >;
  }
>()("t3/scholar/ScholarLedger") {}

export const make = Effect.sync(() =>
  ScholarLedger.of({
    update: Effect.fn("ScholarLedger.update")(function* ({ action, id }) {
      yield* Effect.tryPromise({
        try: (signal) => run("scholar", [action, id], { signal, timeout: 8000, maxBuffer: limit }),
        catch: () => new ScholarLibraryError({ message: "Could not update Scholar Ledger." }),
      });
    }),
    library: Effect.fn("ScholarLedger.library")(function* (id, shared = false) {
      return yield* Effect.tryPromise({
        try: async (signal) => {
          const { stdout } = await run("scholar", [shared ? "shared" : "list", "--json"], {
            encoding: "utf8",
            timeout: 8000,
            maxBuffer: limit,
            signal,
          });
          const notes = shared
            ? decodeShared(stdout).map(({ published, ...note }): typeof ScholarNote.Type => ({
                ...note,
                updatedAt: published,
                status: "shared",
              }))
            : decodeNotes(stdout);
          if (id === undefined) return { notes, html: null };
          const note = notes.find((item) => item.id === id);
          if (!note) throw new Error("Unknown study");
          return { notes, html: await readDocument(note.id, shared, signal) };
        },
        catch: () => new ScholarLibraryError({ message: "Could not read Scholar Ledger." }),
      });
    }),
  }),
);
