import knex from "knex";
import knexConfig from "./knexConfig";

export const db = knex(knexConfig);
