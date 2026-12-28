// How fast Gmail is read. Its own file because the page needs these too.

// Google allows 6,000 units a minute for each mailbox, and opening one
// email costs 20 (since May 2026). This is about 240 a minute.
export const SAVE_SIZE = 40;
export const SAVE_EVERY_MS = 10_000;
// What an action answers when the minute's allowance is used up.
export const SLOW_DOWN = "SLOW_DOWN";

// Customers searched in one go while bringing in the history.
export const SEARCH_SIZE = 60;
