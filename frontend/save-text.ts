export function saveText(filename: string, lines: string[]) {
  const file = new Blob(["\uFEFF", lines.join("\r\n")], {type: "text/plain;charset=utf-8"});
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
