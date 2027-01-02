// External browsers can receive delayed host-bridge timeouts long after
// the game has started. Match only the native error from the verified SDK
// frame. A missing stack, an application frame or a generic timeout stays fatal.
export function isPiHostTimeout(reason: unknown): boolean {
  try {
    if (!(reason instanceof Error) || reason.name !== 'Error' ||
        !/^Messaging promise with id [0-9]+ timed out after 120000ms\.$/.test(reason.message)) return false;
    const stack = reason.stack;
    if (typeof stack !== 'string') return false;
    const lines = stack.split('\n', 2);
    // Chromium prefixes the stack with the error text. WebKit starts with
    // the first frame directly. A deeper SDK caller is not sufficient.
    const first = (lines[0] === 'Error: ' + reason.message ? lines[1] : lines[0])?.trim();
    return !!first && /^(?:at (?:[^()]* \()?|[^@]*@)?https:\/\/sdk\.minepi\.com\/pi-sdk\.js:\d+:\d+\)?$/.test(first);
  } catch {
    // Unexpected reasons and throwing accessors retain normal protection.
    return false;
  }
}
