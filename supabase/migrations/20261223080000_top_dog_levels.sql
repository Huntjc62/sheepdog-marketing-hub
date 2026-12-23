-- The Advanced (Paid and data) and Expert (Strategy) training levels move to Top Dog.
-- Beginner, Improver and Intermediate stay on Herder.
update public.courses set tier = 3 where section in ('paid', 'strategy') and tier <> 3;
