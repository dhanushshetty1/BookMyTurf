// CLIENT_URL holds the website's address, or several separated by commas (for example
// "https://turfarena.co.in,https://www.turfarena.co.in"). All of them may call the API from a
// browser; the first one is used in links inside emails.

/** Every website origin allowed to call the API, or [] when CLIENT_URL is unset. */
export const clientOrigins = () => (process.env.CLIENT_URL || '')
  .split(',')
  .map((value) => value.trim().replace(/\/+$/, ''))
  .filter(Boolean);

/** The website address used in email links (the first of CLIENT_URL), or undefined. */
export const primaryClientUrl = () => clientOrigins()[0];
