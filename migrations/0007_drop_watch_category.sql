-- The "Подивитися" idea category is gone; its ideas move to "Інше".
UPDATE ideas SET category = 'other' WHERE category = 'watch';
