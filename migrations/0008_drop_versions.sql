-- Live updates now go over WebSockets (the Room Durable Object), so the
-- polling counters are no longer needed.
DROP TABLE versions;
