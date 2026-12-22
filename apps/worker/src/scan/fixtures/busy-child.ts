/**
 * [VI] Tiến trình con giả cho test (G5-01): giữ CPU 100% trong số mili giây ghi ở tên file rồi trả chữ đã nhận, để đo
 *      vòng sự kiện của tiến trình cha không bị chặn. Tên file "hang" thì không bao giờ trả lời (thử quá giờ).
 * [EN] A fake child for tests (G5-01): burns 100% CPU for the milliseconds named in the file name, then returns the
 *      text it got, to show the parent's event loop is not blocked. A file named "hang" never answers (timeout test).
 * @req 6.3.6
 */
interface Request {
  id: number;
  input: { bytes: Uint8Array; fileName: string | null };
}

process.on("disconnect", () => process.exit(0));
process.on("message", (message: Request) => {
  const name = message.input.fileName ?? "0";
  if (name === "hang") return;
  const until = Date.now() + Number(name);
  let spin = 0;
  while (Date.now() < until) spin += 1;
  process.send?.({
    id: message.id,
    ok: true,
    extract: {
      parts: [{ source: "document", text: new TextDecoder().decode(message.input.bytes) }],
      spins: spin > 0,
    },
  });
});
