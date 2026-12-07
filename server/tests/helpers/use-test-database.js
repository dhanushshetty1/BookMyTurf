// Import this first in a test file that loads database code: ES module imports run before the
// file's own code, so switching the URL inside the test file would be too late and the tests would
// write to the database in .env. Without TEST_DATABASE_URL, the database tests skip themselves.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
