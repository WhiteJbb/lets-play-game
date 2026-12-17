import express from "express";
import { createApp, listen } from "./app.ts";
const { app, server } = createApp();
app.use(express.static("dist"));
listen(server);
