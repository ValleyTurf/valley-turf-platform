import { expect, it } from "vitest";
import { declineNote, declineReason } from "./declineReasons";

it("keeps the reason and anything they typed", () => {
  expect(declineNote("I'm not ready yet", " Maybe in March ")).toBe("I'm not ready yet: Maybe in March");
  expect(declineNote("The price is too high", "")).toBe("The price is too high");
  expect(declineNote(null, "Moving soon")).toBe("Moving soon");
  expect(declineNote("Made up", null)).toBeNull();
});

it("finds the reason again", () => {
  expect(declineReason("I'm not ready yet: Maybe in March")).toBe("I'm not ready yet");
  expect(declineReason("Moving soon")).toBeNull();
  expect(declineReason(null)).toBeNull();
});
