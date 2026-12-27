-- Development fixtures for one existing account. No schema or password changes.
BEGIN;
SET LOCAL TIME ZONE 'Asia/Kolkata';
SET LOCAL lock_timeout = '5s';
SELECT set_config('demo.account', trim(:'account'), true) AS account,
       set_config('demo.action', :'action', true) AS action \gset

DO $demo$
DECLARE
  owner_id uuid;
  this_month date := date_trunc('month', current_date)::date;
  affected integer;
BEGIN
  -- Locking this row serializes concurrent insert/delete commands for this user.
  SELECT id INTO STRICT owner_id FROM users
    WHERE NOT removed AND (id::text = lower(current_setting('demo.account'))
      OR lower(email) = lower(current_setting('demo.account')))
    FOR UPDATE;

  -- A fixed request ID per slot makes inserts idempotent. Match both the
  -- namespace and the tag, never just a title, date range or user-entered tag.
  IF current_setting('demo.action') = 'delete' THEN
    DELETE FROM entries
      WHERE payer = owner_id AND currency = 'INR' AND gid IS NULL
        AND tags = 'spendmeld-demo-v1'
        AND request_id::text LIKE 'd36f62be-39bc-4e57-a419-%';
    GET DIAGNOSTICS affected = ROW_COUNT;
    RAISE NOTICE 'Deleted % demo transactions.', affected;
  ELSIF current_setting('demo.action') = 'insert' THEN
    WITH periods(slot, first_day, last_day) AS (
      VALUES (1, (this_month - interval '1 month')::date, this_month - 1),
             (2, this_month, current_date)
    ), purchases(seq, title, category, previous_inr, current_inr) AS (
      VALUES
        ( 1, 'Monthly salary',      'Salary',        62500, 65000),
        ( 2, 'Apartment rent',      'Housing',       14500, 14500),
        ( 3, 'Metro pass',          'Transport',      1200,  1250),
        ( 4, 'Groceries',           'Food',           1540,  1820),
        ( 5, 'Home internet',       'Bills',           799,   799),
        ( 6, 'Coffee and snacks',   'Food',           185.5, 225),
        ( 7, 'Mutual fund SIP',     'Investments',   5000,  6000),
        ( 8, 'Pharmacy',            'Health',          340,   590),
        ( 9, 'Cinema tickets',      'Entertainment',   520,   640),
        (10, 'Mobile recharge',     'Bills',           299,   349),
        (11, 'Vegetable market',    'Food',            485,   560),
        (12, 'Petrol',              'Transport',       900,  1150),
        (13, 'Online course',       'Education',       849,   699),
        (14, 'Electricity',         'Bills',          1460,  1210),
        (15, 'Lunch with friends',  'Food',            675,   850),
        (16, 'Freelance payment',   'Other',          6500,  9000),
        (17, 'Train tickets',       'Travel',          980,  1560),
        (18, 'Household supplies',  'Shopping',        645,   885),
        (19, 'Music subscription',  'Entertainment',   119,   119),
        (20, 'Family dinner',       'Food',           1250,  1440),
        (21, 'Taxi ride',           'Transport',       315,   260),
        (22, 'Birthday present',    'Gifts',           850,  1100),
        (23, 'Health insurance',    'Insurance',      1450,  1450),
        (24, 'Weekend groceries',   'Food',           1050,  1245.75),
        (25, 'Books',               'Education',       390,   520),
        (26, 'Fitness class',       'Health',          600,   700),
        (27, 'Weekend stay',        'Travel',         2800,  3400),
        (28, 'Clothing',            'Shopping',       1799,  1099),
        (29, 'Cooking gas',         'Bills',           825,   835),
        (30, 'Bus tickets',         'Transport',       240,   320),
        (31, 'Takeaway dinner',     'Food',            410,   465),
        (32, 'Home maintenance',    'Housing',         950,  1050)
    )
    INSERT INTO entries (payer, request_id, title, category, kind, amount, day, method, tags, currency)
      SELECT owner_id,
        ('d36f62be-39bc-4e57-a419-' || lpad((slot * 100 + seq)::text, 12, '0'))::uuid,
        title, category, CASE WHEN seq IN (1,16) THEN 'income' ELSE 'expense' END,
        (100 * CASE WHEN slot = 1 THEN previous_inr ELSE current_inr END)::bigint,
        first_day + (last_day - first_day) * (seq - 1) / 31,
        'exact', 'spendmeld-demo-v1', 'INR'
      FROM periods CROSS JOIN purchases
      ON CONFLICT (payer, request_id) DO NOTHING;
    GET DIAGNOSTICS affected = ROW_COUNT;
    RAISE NOTICE 'Inserted % demo transactions. Refresh the INR ledger.', affected;
  ELSE
    RAISE EXCEPTION 'Expected insert or delete.';
  END IF;
EXCEPTION
  WHEN no_data_found THEN RAISE EXCEPTION 'Account not found. Use an existing local server email or Account ID.';
  WHEN too_many_rows THEN RAISE EXCEPTION 'Multiple accounts matched. Use the Account ID from Settings.';
END
$demo$;
COMMIT;
