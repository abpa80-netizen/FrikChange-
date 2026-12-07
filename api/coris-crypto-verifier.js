import { createHash } from "node:crypto";

const TRANSFER_TOPIC =
  "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const TOKENS = {
  TRC20: {
    USDT: {
      contract: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
      contractHex: "a614f803b6fd780986a42c78ec9c7f77e6ded13c",
      decimals: 6,
    },
  },
  BEP20: {
    USDT: {
      contract: "0x55d398326f99059fF775485246999027B3197955",
      decimals: 18,
    },
    USDC: {
      contract: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
      decimals: 18,
    },
  },
};

function decimalToUnits(value, decimals) {
  const input = String(value ?? "").trim();
  if (!/^\d+(\.\d+)?$/.test(input)) throw new Error("Montant invalide.");
  const [whole, fraction = ""] = input.split(".");
  if (fraction.length > decimals) throw new Error("Précision du montant invalide.");
  return BigInt(whole) * 10n ** BigInt(decimals) +
    BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
}

function decodeBase58Check(address) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let value = 0n;
  for (const char of address) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) throw new Error("Adresse TRON invalide.");
    value = value * 58n + BigInt(digit);
  }
  let hex = value.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  let bytes = Buffer.from(hex, "hex");
  let leadingZeroes = 0;
  while (address[leadingZeroes] === "1") leadingZeroes++;
  if (leadingZeroes) bytes = Buffer.concat([Buffer.alloc(leadingZeroes), bytes]);
  if (bytes.length !== 25) throw new Error("Longueur d'adresse TRON invalide.");
  const payload = bytes.subarray(0, 21);
  const checksum = bytes.subarray(21);
  const expected = createHash("sha256")
    .update(createHash("sha256").update(payload).digest())
    .digest()
    .subarray(0, 4);
  if (!checksum.equals(expected) || payload[0] !== 0x41) {
    throw new Error("Checksum ou préfixe TRON invalide.");
  }
  return payload.subarray(1).toString("hex").toLowerCase();
}

async function requestJson(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) throw new Error(`Service blockchain indisponible (${response.status}).`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function result(status, reason, extra = {}) {
  return { status, reason, checkedAt: new Date().toISOString(), ...extra };
}

async function verifyTron({ txid, recipientAddress, expectedAmount, asset }) {
  if (!/^[a-f0-9]{64}$/i.test(txid)) {
    return result("rejected", "Le TXID TRON doit contenir 64 caractères hexadécimaux.");
  }
  const token = TOKENS.TRC20[asset];
  if (!token) return result("rejected", `${asset} n'est pas pris en charge sur TRC20.`);
  const recipientHex = decodeBase58Check(recipientAddress);
  if (!process.env.TRON_API_KEY) {
    return result("pending", "Vérification TRON indisponible : configurez TRON_API_KEY côté serveur.");
  }
  const apiUrl = (process.env.TRON_API_URL || "https://api.trongrid.io").replace(/\/$/, "");
  const headers = {
    "Content-Type": "application/json",
    "TRON-PRO-API-KEY": process.env.TRON_API_KEY,
  };

  const receipt = await requestJson(`${apiUrl}/walletsolidity/gettransactioninfobyid`, {
    method: "POST",
    headers,
    body: JSON.stringify({ value: txid }),
  });

  if (!receipt?.id) return result("pending", "Transaction absente de l'état solidifié TRON.");
  if (receipt.result === "FAILED" || receipt.receipt?.result !== "SUCCESS") {
    return result("rejected", "La transaction TRON a échoué ou son exécution n'est pas confirmée.");
  }

  const expectedUnits = decimalToUnits(expectedAmount, token.decimals);
  const logs = Array.isArray(receipt.log) ? receipt.log : [];
  const matching = logs.some((log) => {
    const contract = String(log.address || "").replace(/^41/i, "").toLowerCase();
    const topics = (log.topics || []).map((topic) => String(topic).replace(/^0x/i, "").toLowerCase());
    if (
      contract !== token.contractHex ||
      topics[0] !== TRANSFER_TOPIC ||
      topics.length < 3 ||
      topics[2].slice(-40) !== recipientHex
    ) return false;
    try {
      return BigInt(`0x${String(log.data || "0")}`) === expectedUnits;
    } catch {
      return false;
    }
  });

  if (!matching) {
    return result("rejected", "Aucun événement USDT TRC20 solidifié ne correspond au destinataire et au montant attendus.");
  }
  return result("verified", "Transfert USDT TRC20 confirmé dans l'état solidifié de TRON.", {
    network: "TRC20",
    asset,
    tokenContract: token.contract,
    confirmations: 1,
    finality: "solidified",
  });
}

async function verifyBep20({ txid, recipientAddress, expectedAmount, asset }) {
  if (!/^0x[a-f0-9]{64}$/i.test(txid)) {
    return result("rejected", "Le hash BEP20 doit commencer par 0x et contenir 64 caractères hexadécimaux.");
  }
  const token = TOKENS.BEP20[asset];
  if (!token) return result("rejected", `${asset} n'est pas pris en charge sur BEP20.`);
  if (!/^0x[a-f0-9]{40}$/i.test(recipientAddress)) {
    return result("rejected", "Adresse destinataire BNB Smart Chain invalide.");
  }
  const rpcUrl = process.env.BSC_RPC_URL;
  if (!rpcUrl) return result("pending", "Vérification BEP20 indisponible : BSC_RPC_URL n'est pas configurée côté serveur.");

  let rpcId = 0;
  const rpc = async (method, params = []) => {
    const response = await requestJson(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
    });
    if (response.error) throw new Error(response.error.message || "Erreur RPC BNB Chain.");
    return response.result;
  };

  const chainId = await rpc("eth_chainId");
  if (chainId !== "0x38") return result("rejected", "Le fournisseur RPC configuré n'est pas BNB Smart Chain mainnet.");

  const receipt = await rpc("eth_getTransactionReceipt", [txid]);
  if (!receipt) return result("pending", "Transaction non encore incluse dans un bloc BNB Chain.");
  if (receipt.status !== "0x1") return result("rejected", "La transaction BEP20 a échoué.");

  const latestBlock = BigInt(await rpc("eth_blockNumber"));
  const confirmations = Number(latestBlock - BigInt(receipt.blockNumber) + 1n);
  const configuredMinimum = Number.parseInt(process.env.BSC_MIN_CONFIRMATIONS || "15", 10);
  const minimum = Number.isFinite(configuredMinimum) ? Math.max(15, configuredMinimum) : 15;
  if (confirmations < minimum) {
    return result("pending", `Confirmations insuffisantes : ${confirmations}/${minimum}.`, {
      network: "BEP20",
      confirmations,
      requiredConfirmations: minimum,
    });
  }

  const expectedUnits = decimalToUnits(expectedAmount, token.decimals);
  const recipientTopic = recipientAddress.slice(2).toLowerCase().padStart(64, "0");
  const matching = (receipt.logs || []).some((log) => {
    const topics = (log.topics || []).map((topic) => String(topic).replace(/^0x/i, "").toLowerCase());
    if (
      String(log.address || "").toLowerCase() !== token.contract.toLowerCase() ||
      topics[0] !== TRANSFER_TOPIC ||
      topics.length < 3 ||
      topics[2] !== recipientTopic
    ) return false;
    try {
      return BigInt(log.data || "0x0") === expectedUnits;
    } catch {
      return false;
    }
  });

  if (!matching) {
    return result("rejected", `Aucun événement ${asset} BEP20 du contrat autorisé ne correspond au destinataire et au montant attendus.`);
  }
  return result("verified", `Transfert ${asset} BEP20 confirmé sur BNB Smart Chain.`, {
    network: "BEP20",
    asset,
    tokenContract: token.contract,
    confirmations,
    requiredConfirmations: minimum,
    chainId: 56,
  });
}

export async function verifyCorisCryptoTransfer({
  txid,
  network,
  recipientAddress,
  expectedAmount,
  asset,
}) {
  try {
    const normalizedNetwork = String(network || "").trim().toUpperCase();
    const normalizedAsset = String(asset || "").trim().toUpperCase();
    if (!TOKENS[normalizedNetwork]?.[normalizedAsset]) {
      return result("rejected", "Combinaison jeton/réseau non autorisée. Acceptés : USDT-TRC20, USDT-BEP20 et USDC-BEP20.");
    }
    if (!recipientAddress || !String(recipientAddress).trim()) {
      return result("rejected", "Adresse destinataire manquante.");
    }
    if (!Number.isFinite(Number(expectedAmount)) || Number(expectedAmount) <= 0) {
      return result("rejected", "Montant attendu invalide.");
    }
    const args = {
      txid: String(txid || "").trim(),
      recipientAddress: String(recipientAddress).trim(),
      expectedAmount,
      asset: normalizedAsset,
    };
    return normalizedNetwork === "TRC20"
      ? await verifyTron(args)
      : await verifyBep20(args);
  } catch (error) {
    const message = error?.message || "Vérification blockchain temporairement indisponible.";
    const isInputError = /invalide|invalid|précision|precision|checksum|longueur/i.test(message);
    return result(isInputError ? "rejected" : "pending", message);
  }
}
