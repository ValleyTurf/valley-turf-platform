// Who may change the year-end books: anyone who can open Profit & Loss.
import "server-only";
import { requireCan } from "@/lib/access";

export const requireBooks = () => requireCan("profit_loss");
