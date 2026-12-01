// Slash commands are registered automatically when index.js starts.
// Run `npm run deploy-commands` only if you want to refresh them manually.
require('dotenv').config();
const { REST, Routes } = require('discord.js');
const fs = require('node:fs');
const vm = require('node:vm');
// Keep registration in sync by requiring the main entrypoint in normal startup.
console.log('Use `npm start` to register the current La Couronne commands and start the bot.');
