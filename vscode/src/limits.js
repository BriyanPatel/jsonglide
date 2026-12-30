export const LARGEST = 400e6;                    // what the page takes
export const DOCUMENT = 50 * 1024 * 1024;        // what VS Code gives to extensions as a document

export const size = (n) => (n < 1000 ? `${n} bytes` : n < 1e6 ? `${(n / 1e3).toFixed(1)} KB` : `${(n / 1e6).toFixed(1)} MB`);
export const tooLarge = (name, n) => `${name} is ${size(n)}. JSONGlide opens files up to ${size(LARGEST)}.`;
