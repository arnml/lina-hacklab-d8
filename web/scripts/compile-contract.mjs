// Compiles every contract in contracts/*.sol. Full artifacts (ABI + bytecode) go to contracts/artifacts/
// (gitignored); the ABIs of the v2 contracts are also written to contracts/abi/ (committed, for integration).
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import solc from "solc";

const root = process.cwd();
const contractsDir = path.join(root, "contracts");
const files = (await readdir(contractsDir)).filter(name => name.endsWith(".sol"));
const sources = {};
for (const name of files) sources[name] = { content: await readFile(path.join(contractsDir, name), "utf8") };
const input = {
  language: "Solidity",
  sources,
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: "cancun",
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};
const findImports = importPath => {
  try {
    return { contents: readFileSync(path.join(root, "node_modules", importPath), "utf8") };
  } catch {
    return { error: `Import não encontrado: ${importPath}` };
  }
};
const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
const errors = (output.errors ?? []).filter(item => item.severity === "error");
if (errors.length) throw new Error(errors.map(item => item.formattedMessage).join("\n"));
await mkdir(path.join(contractsDir, "artifacts"), { recursive: true });
await mkdir(path.join(contractsDir, "abi"), { recursive: true });
for (const file of files) {
  for (const [contractName, artifact] of Object.entries(output.contracts[file] ?? {})) {
    if (!artifact.evm.bytecode.object) continue; // interfaces
    await writeFile(path.join(contractsDir, "artifacts", `${contractName}.json`), JSON.stringify({
      contractName, abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}`,
    }, null, 2));
    if (contractName !== "LinaShare") {
      await writeFile(path.join(contractsDir, "abi", `${contractName}.json`), `${JSON.stringify(artifact.abi, null, 2)}\n`);
    }
    console.log(`Contrato ${contractName} compilado em contracts/artifacts/${contractName}.json`);
  }
}
