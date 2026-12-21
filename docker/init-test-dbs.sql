-- Separate databases for automated tests, so they never touch development data.
CREATE DATABASE compagnon_test OWNER compagnon;
CREATE DATABASE compagnon_e2e OWNER compagnon;
