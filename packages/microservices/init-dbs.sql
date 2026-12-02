-- Executed by postgres on first container start.
-- Creates one database per microservice so each owns its own data.
CREATE DATABASE orders_db;
CREATE DATABASE payments_db;
CREATE DATABASE shipping_db;
