import { describe, expect, it } from "vitest";
import { looksLikeSpam } from "./spamLogic";

const entry = (name: string, email: string, street: string, city: string, zip: string) => ({ name, email, street, city, zip });

describe("looksLikeSpam", () => {
  it.each([
    entry("Bjakind", "s.a.helo.ha.yu34@gmail.com", "Uxjfmwbo", "Tjghjh", "63572"),
    entry("Vtksha", "t.u.horeka.z787@gmail.com", "Xihdojb", "Wzexcrrhv", "53395"),
    entry("Bgvnu", "f.i.mu.suse.x.i.60@gmail.com", "Bjgkezzs", "Vzcscsv", "35157"),
    entry("Swttrui", "a.j.o.xib.uximu.j.6.4@gmail.com", "Pcwvhj", "Brpwegmlbb", "36083"),
    entry("sahib", "abc@gmail.com", "asdfsv", "wsdfv", "10001"),
    entry("Enhla", "yuvi.mi.gu.x07.4@gmail.com", "Wihzb", "Hujzftwhjl", "75070"),
    entry("Fqilqcmd", "p.eya.t.uy.ab3.0@gmail.com", "Oeolyux", "Feznc", "14651"),
    entry("Lsfva", "lu.v.i.hib456@gmail.com", "Agabfod", "Plaglyfux", "17138"),
  ])("catches $name", (e) => expect(looksLikeSpam(e)).toBe(true));

  it.each([
    entry("Laura Walker", "", "2719 W Wayne Lane", "Anthem", "85086"),
    entry("Jason Horowitz", "jason@example.com", "111 Broadway", "New York", "10006"),
    entry("Bo", "b.j.k.ng@gmail.com", "1450 E Germann Rd", "Chandler", "85286"),
    entry("Ng", "", "Broadway", "Mesa", "85204"),
    entry("Prince", "a.b.c.d@gmail.com", "Lot 12", "Queen Creek", "85142"),
    entry("Mary Smith", "mary@example.com", "Somewhere in Gilbert", "Gilbert", ""),
    entry("", "", "", "", ""),
  ])("leaves $name alone", (e) => expect(looksLikeSpam(e)).toBe(false));

  it("trusts the hidden box", () => {
    expect(looksLikeSpam({ ...entry("Laura Walker", "", "2719 W Wayne Lane", "Anthem", "85086"), trap: "http://x" })).toBe(true);
  });
});
