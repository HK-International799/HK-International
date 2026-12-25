// Keep memory bounded when the browser prepares a large batch.
export async function archive(
  rows,
  format,
  fetchPdf,
  fetchSheet,
  filename,
  save,
) {
  const Zip = (await import("jszip")).default;
  let z = new Zip(),
    n = 0,
    bytes = 0,
    part = 1;
  const errors = [];
  async function flush() {
    if (!bytes) return;
    await save(
      await z.generateAsync({ type: "blob" }),
      "IOSH-" + format + "-" + part++ + ".zip",
    );
    bytes = 0;
    z = new Zip();
  }
  for (const row of rows) {
    for (const [k, x] of row.items.entries()) {
      if (
        format === "results"
          ? k !== 0
          : format === "original"
            ? !x.id
            : format === "blank"
              ? !x.assigned
              : x.draft == null && x.score == null
      )
        continue;
      const name =
        format === "results"
          ? row.id + "-result.pdf"
          : filename(row, k, format);
      try {
        const blob =
          format === "results"
            ? await fetchSheet(row)
            : await fetchPdf(row.id, k, format);
        if (!blob.size) throw Error("Empty file");
        if (bytes + blob.size > 64 * 1024 * 1024) await flush();
        z.file(name, new Uint8Array(await blob.arrayBuffer()));
        bytes += blob.size;
        n++;
      } catch {
        errors.push(name);
      }
    }
  }
  await flush();
  return { n, errors };
}
