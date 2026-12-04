import { readFile, writeFile, mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import solc from "solc";

const root = process.cwd();
const sourcePath = path.join(root, "contracts", "LinaShare.sol");
const source = await readFile(sourcePath, "utf8");
const input = {
  language: "Solidity",
  sources: { "LinaShare.sol": { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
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
const artifact = output.contracts["LinaShare.sol"].LinaShare;
await mkdir(path.join(root, "contracts", "artifacts"), { recursive: true });
await writeFile(path.join(root, "contracts", "artifacts", "LinaShare.json"), JSON.stringify({
  contractName: "LinaShare", abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}`,
}, null, 2));
console.log("Contrato LinaShare compilado em contracts/artifacts/LinaShare.json");
