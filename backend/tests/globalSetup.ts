import { execSync } from "child_process";
import { applyTestEnv } from "./testEnv";

export default function setup() {
  applyTestEnv();
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: process.env });
}
