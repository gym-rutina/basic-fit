/**
 * Offers `data` to the user as a pretty-printed JSON file download
 * (blob → temporary <a download> → click → revoke).
 *
 * @param {string} filename
 * @param {unknown} data JSON-serialisable
 */
export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
