// Every customer with a phone number, for matching a number typed in any
// format (inbound texts and calls, portal sign-in). Read in pages: one
// request stops at 1000 rows, and there are more customers than that.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";

export type CustomerPhone = {
  jobber_client_id: string;
  phone: string;
  email: string | null;
  full_name: string | null;
};

export async function listCustomerPhones(): Promise<CustomerPhone[]> {
  const { data, error } = await fetchAllRows<CustomerPhone>((from, to) =>
    supabaseServer
      .from("customers")
      .select("jobber_client_id, phone, email, full_name")
      .not("jobber_client_id", "is", null)
      .not("phone", "is", null)
      .order("jobber_client_id")
      .range(from, to)
  );
  if (error) console.error("Failed to load customer phone numbers:", error.message);
  return data;
}
