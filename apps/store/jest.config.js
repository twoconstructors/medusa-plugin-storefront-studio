const { loadEnv } = require("@medusajs/utils");
loadEnv("test", process.cwd());

module.exports = {
  transform: {
    "^.+\\.[jt]s$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "typescript", decorators: true },
        },
      },
    ],
  },
  testEnvironment: "node",
  moduleFileExtensions: ["js", "ts", "json"],
  modulePathIgnorePatterns: ["dist/", "<rootDir>/.medusa/"],
  setupFiles: ["./integration-tests/setup.js"],
};

if (process.env.TEST_TYPE === "integration:http") {
  module.exports.testMatch = ["**/integration-tests/http/*.spec.[jt]s"];
  // Medusa's test runner makes a database for each file.
  module.exports.maxWorkers = require("./integration-tests/workers");
  // A process keeps memory of every file it ran. One that ran them all, as on four
  // cores, ends without memory, so it is replaced between two files.
  module.exports.workerIdleMemoryLimit = "1.5GB";
  module.exports.setupFilesAfterEnv = ["./integration-tests/http/retry.js"];
  module.exports.reporters = [
    "default",
    "./integration-tests/http/flaky-reporter.js",
  ];
} else if (process.env.TEST_TYPE === "unit") {
  module.exports.testMatch = ["**/src/**/__tests__/**/*.unit.spec.[jt]s"];
}
