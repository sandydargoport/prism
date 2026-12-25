-- ============================================================================
-- Prism Demo Data Seed
-- Runs on first PostgreSQL container creation only when PRISM_DEMO_SEED=true
-- (see ../03-demo-seed.sh). scripts/demo-reset.sh reapplies it nightly.
-- Creates a demo family with sample data for all features.
--
-- Demo PINs: 1234 (all users)
-- ============================================================================

DO $$
DECLARE
    alex_id UUID;
    jordan_id UUID;
    emma_id UUID;
    sophie_id UUID;
    chore_dishwasher_id UUID;
    chore_bed_id UUID;
    chore_pets_id UUID;
    chore_room_id UUID;
    grocery_list_id UUID;
    hardware_list_id UUID;
    pin_hash TEXT := '$2a$12$GSuYU2yztgNzxPDgT8n0AON8F5E00niiiE4rdM9NZALC/alM/30xS';
    today DATE := CURRENT_DATE;
    tomorrow DATE := CURRENT_DATE + 1;
    next_week DATE := CURRENT_DATE + 7;
    next_month DATE := CURRENT_DATE + INTERVAL '1 month';
    week_start DATE := CURRENT_DATE - EXTRACT(DOW FROM CURRENT_DATE)::INTEGER;
    -- Dates above are this session's, which is the container's zone. Event
    -- times are wall times in that zone too, and timestamp columns hold UTC
    -- (the app opens every connection with TimeZone=UTC), so each is
    -- converted on the way in rather than stored as written.
    seed_tz TEXT := current_setting('TimeZone');
BEGIN

    -- Skip if already seeded
    IF EXISTS (SELECT 1 FROM users LIMIT 1) THEN
        RAISE NOTICE 'Database already has users, skipping seed';
        RETURN;
    END IF;

    RAISE NOTICE 'Seeding database with demo data...';

    -- ========================================================================
    -- USERS (Family Members)
    -- ========================================================================
    INSERT INTO users (name, role, color, pin, email, preferences)
    VALUES ('Alex', 'parent', '#3B82F6', pin_hash, 'alex@example.com', '{"theme": "system"}')
    RETURNING id INTO alex_id;

    INSERT INTO users (name, role, color, pin, email, preferences)
    VALUES ('Jordan', 'parent', '#EC4899', pin_hash, 'jordan@example.com', '{"theme": "system"}')
    RETURNING id INTO jordan_id;

    INSERT INTO users (name, role, color, pin, preferences)
    VALUES ('Emma', 'child', '#10B981', pin_hash, '{}')
    RETURNING id INTO emma_id;

    INSERT INTO users (name, role, color, pin, preferences)
    VALUES ('Sophie', 'child', '#F59E0B', pin_hash, '{}')
    RETURNING id INTO sophie_id;

    RAISE NOTICE '  Created 4 family members';

    -- ========================================================================
    -- TASKS
    -- ========================================================================
    INSERT INTO tasks (title, description, assigned_to, due_date, priority, category, created_by) VALUES
        ('Schedule dentist appointments', 'Book checkups for the whole family', jordan_id, next_week, 'medium', 'Health', jordan_id),
        ('Fix leaky faucet in bathroom', 'The upstairs bathroom faucet is dripping', alex_id, tomorrow, 'high', 'Home', jordan_id),
        ('Science project research', 'Research solar system for school project', emma_id, next_week, 'high', 'School', emma_id),
        ('Practice piano', '30 minutes of practice', sophie_id, today, 'medium', 'Activities', jordan_id),
        ('Buy birthday gift for Grandma', NULL, alex_id, next_week, 'medium', 'Shopping', alex_id);

    INSERT INTO tasks (title, assigned_to, due_date, priority, category, completed, completed_at, completed_by, created_by)
    VALUES ('Return library books', emma_id, tomorrow, 'low', 'Errands', true, now() AT TIME ZONE 'UTC', emma_id, jordan_id);

    RAISE NOTICE '  Created 6 tasks';

    -- ========================================================================
    -- FAMILY MESSAGES
    -- ========================================================================
    INSERT INTO family_messages (message, author_id, important, pinned) VALUES
        ('Soccer practice moved to 4pm today!', jordan_id, true, true),
        ('Great job on your spelling test, Emma!', alex_id, false, false),
        ('Grandma is coming to visit this weekend', jordan_id, false, true),
        ('Don''t forget to feed the fish!', sophie_id, false, false);

    RAISE NOTICE '  Created 4 family messages';

    -- ========================================================================
    -- EVENTS
    -- ========================================================================
    -- A full week around today, past days included. Each row is a day from
    -- today and wall times, converted like every other time here.
    INSERT INTO events (title, location, start_time, end_time, color, created_by)
    SELECT v.title, v.location,
        (((today + v.day) + v.starts) AT TIME ZONE seed_tz) AT TIME ZONE 'UTC',
        (((today + v.day) + v.ends) AT TIME ZONE seed_tz) AT TIME ZONE 'UTC',
        v.color, v.person
    FROM (VALUES
        ('Dinner at Grandma''s', NULL, -3, TIME '17:30', TIME '20:00', '#EC4899', jordan_id),
        ('Swim Lesson', 'Community Center', -2, TIME '16:30', TIME '17:15', '#F59E0B', sophie_id),
        ('Lunch with the Team', NULL, -1, TIME '12:00', TIME '13:00', '#3B82F6', alex_id),
        ('Band Rehearsal', 'Maple Elementary', 0, TIME '14:30', TIME '15:30', '#10B981', emma_id),
        ('Dentist Appointment', 'Dr. Smith''s Office', 1, TIME '09:00', TIME '10:00', '#3B82F6', alex_id),
        ('Piano Lesson', NULL, 1, TIME '16:00', TIME '16:45', '#F59E0B', sophie_id),
        ('Book Club', 'Coffee shop', 2, TIME '19:00', TIME '20:30', '#EC4899', jordan_id),
        ('Family Movie Night', NULL, 3, TIME '18:00', TIME '20:00', '#EC4899', jordan_id),
        ('Haircut', NULL, 4, TIME '10:00', TIME '11:00', '#EC4899', jordan_id),
        ('Science Fair', 'Maple Elementary', 5, TIME '13:00', TIME '15:00', '#10B981', emma_id),
        ('Neighborhood BBQ', NULL, 6, TIME '12:00', TIME '15:00', '#EC4899', alex_id)
    ) AS v(title, location, day, starts, ends, color, person);

    -- Weekly ones, begun three weeks back so this week's past days have them.
    INSERT INTO events (title, location, start_time, end_time, color, created_by, recurring, recurrence_rule)
    SELECT v.title, v.location,
        (((week_start - 21 + v.weekday) + v.starts) AT TIME ZONE seed_tz) AT TIME ZONE 'UTC',
        (((week_start - 21 + v.weekday) + v.ends) AT TIME ZONE seed_tz) AT TIME ZONE 'UTC',
        v.color, v.person, true, v.rule
    FROM (VALUES
        ('School Drop-off', NULL, 1, TIME '08:00', TIME '08:30', '#3B82F6', alex_id, 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'),
        ('Soccer Practice', 'Community Park', 2, TIME '16:00', TIME '17:30', '#10B981', emma_id, 'FREQ=WEEKLY;BYDAY=TU,TH'),
        ('Scouts Meeting', 'Community Center', 3, TIME '18:00', TIME '19:00', '#F59E0B', sophie_id, 'FREQ=WEEKLY;BYDAY=WE'),
        ('Family Game Night', NULL, 6, TIME '19:00', TIME '21:00', '#EC4899', jordan_id, 'FREQ=WEEKLY;BYDAY=SA')
    ) AS v(title, location, weekday, starts, ends, color, person, rule);

    UPDATE events SET description = 'Vote on the movie by Friday!' WHERE title = 'Family Movie Night';

    RAISE NOTICE '  Created 15 events';

    -- ========================================================================
    -- CHORES
    -- ========================================================================
    INSERT INTO chores (title, description, category, assigned_to, frequency, point_value, requires_approval, created_by)
    VALUES ('Empty dishwasher', 'Put away all clean dishes', 'dishes', emma_id, 'daily', 5, false, jordan_id)
    RETURNING id INTO chore_dishwasher_id;

    INSERT INTO chores (title, description, category, frequency, point_value, requires_approval, created_by)
    VALUES ('Make bed', 'Make your bed before school', 'cleaning', 'daily', 2, false, jordan_id)
    RETURNING id INTO chore_bed_id;

    INSERT INTO chores (title, description, category, assigned_to, frequency, point_value, requires_approval, created_by)
    VALUES ('Feed the pets', 'Feed the fish and cat', 'pets', sophie_id, 'daily', 3, false, alex_id)
    RETURNING id INTO chore_pets_id;

    INSERT INTO chores (title, description, category, frequency, point_value, requires_approval, created_by)
    VALUES ('Clean room', 'Tidy up and vacuum your room', 'cleaning', 'weekly', 10, true, jordan_id)
    RETURNING id INTO chore_room_id;

    RAISE NOTICE '  Created 4 chores';

    -- Chore completions
    INSERT INTO chore_completions (chore_id, completed_by, points_awarded) VALUES
        (chore_dishwasher_id, emma_id, 5),
        (chore_pets_id, sophie_id, 3);

    RAISE NOTICE '  Created 2 chore completions';

    -- ========================================================================
    -- SHOPPING LISTS
    -- ========================================================================
    INSERT INTO shopping_lists (name, icon, color, sort_order)
    VALUES ('Grocery', 'shopping-cart', '#10B981', 1)
    RETURNING id INTO grocery_list_id;

    INSERT INTO shopping_lists (name, icon, color, sort_order)
    VALUES ('Hardware', 'wrench', '#F59E0B', 2)
    RETURNING id INTO hardware_list_id;

    RAISE NOTICE '  Created 2 shopping lists';

    -- Shopping items
    INSERT INTO shopping_items (list_id, name, quantity, unit, category, added_by) VALUES
        (grocery_list_id, 'Milk', 1, 'gallon', 'dairy', jordan_id),
        (grocery_list_id, 'Bread', 2, 'loaves', 'bakery', jordan_id),
        (grocery_list_id, 'Apples', 6, NULL, 'produce', alex_id),
        (grocery_list_id, 'Chicken breast', 2, 'lbs', 'meat', jordan_id),
        (hardware_list_id, 'Lightbulbs', 4, NULL, 'household', alex_id),
        (hardware_list_id, 'Furnace filter', 1, NULL, 'household', alex_id);

    RAISE NOTICE '  Created 6 shopping items';

    -- ========================================================================
    -- MEALS
    -- ========================================================================
    -- `date` is the meal's absolute day = week_start + the offset of its weekday
    -- within [week_start, week_start+6] (EXTRACT(DOW) is 0=Sunday). Mirrors
    -- migration 0020 / src/lib/utils/mealDate.ts.
    INSERT INTO meals (name, day_of_week, meal_type, week_of, date, created_by) VALUES
        ('Spaghetti and Meatballs', 'monday',  'dinner', week_start, (week_start + ((1 - EXTRACT(DOW FROM week_start)::int + 7) % 7)), jordan_id),
        ('Grilled Chicken Salad',   'tuesday', 'dinner', week_start, (week_start + ((2 - EXTRACT(DOW FROM week_start)::int + 7) % 7)), jordan_id),
        ('Taco Tuesday',            'tuesday', 'lunch',  week_start, (week_start + ((2 - EXTRACT(DOW FROM week_start)::int + 7) % 7)), jordan_id),
        ('Pizza Night',             'friday',  'dinner', week_start, (week_start + ((5 - EXTRACT(DOW FROM week_start)::int + 7) % 7)), alex_id);

    RAISE NOTICE '  Created 4 meal plans';

    -- ========================================================================
    -- MAINTENANCE REMINDERS
    -- ========================================================================
    INSERT INTO maintenance_reminders (title, category, description, schedule, next_due, assigned_to, created_by) VALUES
        ('Change furnace filter', 'home', 'Replace the HVAC filter', 'quarterly', next_month, alex_id, alex_id),
        ('Car oil change', 'car', 'Family car - regular oil change', 'quarterly', next_month, alex_id, alex_id),
        ('Test smoke detectors', 'home', NULL, 'monthly', next_month, NULL, jordan_id);

    RAISE NOTICE '  Created 3 maintenance reminders';

    -- ========================================================================
    -- BIRTHDAYS
    -- ========================================================================
    INSERT INTO birthdays (name, birth_date, user_id) VALUES
        ('Emma', '2014-09-10', emma_id),
        ('Sophie', '2017-12-03', sophie_id);

    RAISE NOTICE '  Created 2 birthdays';

    -- ========================================================================
    -- GOALS
    -- ========================================================================
    INSERT INTO goals (name, description, point_cost, emoji, priority, recurring, recurrence_period) VALUES
        ('Weekly Allowance', 'Earn your weekly spending money', 50, '💰', 1, true, 'weekly'),
        ('Ice Cream Trip', 'Family trip to the ice cream shop', 100, '🍦', 2, false, NULL),
        ('Movie Night', 'Pick the movie for family movie night', 75, '🎬', 3, false, NULL);

    RAISE NOTICE '  Created 3 goals';

    -- ========================================================================
    -- SETTINGS
    -- ========================================================================
    INSERT INTO settings (key, value) VALUES
        ('theme', '{"mode": "system"}'),
        ('location', '{"city": "Springfield", "state": "IL", "country": "US"}'),
        ('security', '{"requirePinForEvents": true, "requirePinForDelete": true, "requirePinForSettings": true, "sessionTimeout": 30}');

    -- What finishing the setup wizard writes: without setupComplete the app
    -- opens the wizard instead of this family.
    INSERT INTO settings (key, value) VALUES
        ('displayUserId', to_jsonb(alex_id::text)),
        ('setupComplete', jsonb_build_object('completedAt', now()));
    -- As setup writes it (NEW_INSTALL_HIDDEN_HOURS).
    INSERT INTO settings (key, value) VALUES
        ('calendarHiddenHours', '{"mode":"auto-fit","startHour":0,"endHour":6,"bufferHours":1,"enabled":true}');

    RAISE NOTICE '  Created 6 settings';

    -- ========================================================================
    -- DEFAULT LAYOUT
    -- ========================================================================
    -- Same widgets as DEFAULT_TEMPLATE (src/lib/constants/layoutTemplates.ts)
    -- and the seed.ts layout, in current 48-column units. Keep all three in
    -- sync; seedDefaultLayout.test.ts fails if this one drifts.
    INSERT INTO layouts (name, is_default, orientation, widgets, created_by) VALUES
        ('Default Dashboard', true, 'landscape',
         '[{"i":"weather","x":0,"y":0,"w":24,"h":24},{"i":"clock","x":24,"y":0,"w":24,"h":6},{"i":"tasks","x":24,"y":6,"w":24,"h":6},{"i":"chores","x":24,"y":12,"w":24,"h":6},{"i":"shopping","x":24,"y":18,"w":24,"h":6}]',
         alex_id);

    RAISE NOTICE '  Created 1 layout';

    RAISE NOTICE '';
    RAISE NOTICE 'Database seeded successfully!';
    RAISE NOTICE 'Default PIN for all users: 1234';

END $$;
