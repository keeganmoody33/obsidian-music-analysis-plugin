import esbuild from "esbuild";
import fs from "fs/promises";

const production = process.env.NODE_ENV === "production";
const outputDir = "dist/plugin";

const baseConfig = {
  bundle: true,
  color: true,
  logLevel: "info",
  target: "es2020",
};

async function buildMain(workerSource) {
  await esbuild.build({
    ...baseConfig,
    entryPoints: ["src/main.ts"],
    outfile: `${outputDir}/main.js`,
    platform: "browser",
    format: "cjs",
    external: ["obsidian"],
    define: {
      "process.env.NODE_ENV": production ? '"production"' : '"development"',
    },
    sourcemap: production ? false : "inline",
    plugins: [{
      name: "inline-analysis-worker",
      setup(build) {
        build.onResolve({ filter: /^music-analysis-worker$/ }, ({ path }) => ({
          path,
          namespace: "analysis-worker",
        }));
        build.onLoad({ filter: /.*/, namespace: "analysis-worker" }, () => ({
          contents: workerSource,
          loader: "text",
        }));
      },
    }],
  });
}

async function buildWorker() {
  const { outputFiles } = await esbuild.build({
    ...baseConfig,
    entryPoints: ["src/worker.ts"],
    write: false,
    platform: "browser",
    format: "iife",
    define: {
      "process.env.NODE_ENV": production ? '"production"' : '"development"',
      // Obsidian's Electron workers expose process, but Essentia must use its web path.
      "process.versions.node": "undefined",
    },
    minify: production,
    alias: {
      fs: "./stubs/fs.js",
      path: "./stubs/path.js",
    },
  });
  return outputFiles[0].text;
}

async function build() {
  await buildMain(await buildWorker());
  await fs.copyFile("manifest.json", `${outputDir}/manifest.json`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
