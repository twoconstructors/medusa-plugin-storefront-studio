/** What is no whole number stays as it was typed, for the server to refuse. */
export const typedNumber = (text: string): number | string =>
  /^\s*-?\d{1,15}\s*$/.test(text) ? Number(text) : text
