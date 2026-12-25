-- Clears out leftovers found in the December 2026 scan. Nothing is deleted.

-- The 8 test invoices made in Ryan's own name while CRM invoicing was being
-- built. Voided so Match Deposits stops offering them.
update invoices
set status = 'void', updated_at = now()
where customer_name = 'Ryan Gordon'
  and invoice_number between 'INV-2026-0001' and 'INV-2026-0008'
  and status in ('sent', 'overdue');

-- Four spam entries (made-up names, streets and cities). Moved to
-- Permanently canceled, which hides them everywhere and can be undone from
-- the customer's page.
update customers
set permanently_canceled_at = now(), permanently_canceled_reason = 'bad_fit'
where jobber_client_id in (
    'native-6382aaa6-c870-46d3-a93d-6749f6588255',
    'native-7e178b0b-d406-432b-a64b-cabd1328106a',
    'native-60b49602-44b6-4873-a5f5-3a5d95672bbd',
    'native-0db7a0a0-e50f-4a44-b9bc-179f81fe3b05'
  )
  and permanently_canceled_at is null;
