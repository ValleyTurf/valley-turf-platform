// Spots bot sign-ups on the public forms. Eight got in as customers in fall
// 2026, all random letters: "Bjakind, Uxjfmwbo, Tjghjh, Ba 63572".
//
// Takes several oddities together, so one unusual thing about a real person
// (an out-of-state owner, a one-word street) never counts against them.
export type FormEntry = {
  name: string | null;
  email: string | null;
  street: string | null;
  city: string | null;
  zip: string | null;
  // A box people can't see. Only a bot fills it in.
  trap?: string | null;
};

const SPAM_AT = 3;

export function looksLikeSpam(entry: FormEntry): boolean {
  if (entry.trap?.trim()) return true;
  const text = (value: string | null) => (value ?? "").trim();
  const street = text(entry.street);
  const mailbox = text(entry.email).toLowerCase().split("@")[0];

  let odd = 0;
  if (street && !/\d/.test(street)) odd++;
  if (street && !/\s/.test(street)) odd++;
  if (text(entry.zip) && !/^8[56]\d{3}/.test(text(entry.zip))) odd++;
  // d.o.t.s spread through a Gmail name make one account look like many.
  if ((mailbox.match(/\./g) ?? []).length >= 3) odd++;
  if (hasNoVowels(text(entry.city)) || hasNoVowels(street)) odd++;
  if (text(entry.name) && !/\s/.test(text(entry.name)) && hasNoVowels(text(entry.name))) odd++;
  return odd >= SPAM_AT;
}

// "Vzcscsv", "wsdfv". Short words like "Dr" or "NW" are too short to judge.
function hasNoVowels(value: string): boolean {
  return /^[a-z]{4,}$/i.test(value) && !/[aeiouy]{1}/i.test(value);
}
