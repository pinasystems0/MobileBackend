const axios = require("axios");
const mongoose = require("mongoose");

require("dotenv").config();

const BRAVE_API_URL = "https://api.search.brave.com/res/v1/web/search";
const BRAVE_MONTHLY_LIMIT = 1000;
const BRAVE_COUNT = 5;
const BRAVE_COUNTRY = "IN";
const BRAVE_LANGUAGE = "en";

const KEYWORDS = [
  "latest",
  "current",
  "today",
  "recent",
  "update",
  "2024",
  "2025",
  "compare",
  "vs",
  "difference",
  "growth",
  "trend",
];

const YEAR_PATTERN = /\b\d{4}\b/;

function getCurrentMonthKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function shouldUseBrave(prompt) {
  if (!prompt || typeof prompt !== "string") {
    return false;
  }

  const normalized = prompt.toLowerCase();
  if (YEAR_PATTERN.test(normalized)) {
    return true;
  }

  return KEYWORDS.some((keyword) => normalized.includes(keyword));
}

function cleanText(value) {
  if (typeof value !== "string") {
    return "";
  }
  return value.replace(/\s+/g, " ").trim();
}

function collectBraveSnippets(data) {
  const snippets = [];
  const webResults = Array.isArray(data?.web?.results) ? data.web.results : [];
  const newsResults = Array.isArray(data?.news?.results) ? data.news.results : [];

  for (const item of webResults) {
    const title = cleanText(item?.title);
    const description = cleanText(item?.description);
    if (title || description) {
      snippets.push({ title, description });
    }
  }

  for (const item of newsResults) {
    const title = cleanText(item?.title);
    const description = cleanText(item?.description);
    if (title || description) {
      snippets.push({ title, description });
    }
  }

  return snippets;
}

async function canUseBraveAndIncrement() {
  if (!process.env.BRAVE_API_KEY) {
    return false;
  }

  if (mongoose.connection.readyState !== 1) {
    return false;
  }

  const month = getCurrentMonthKey();
  const collection = mongoose.connection.collection("brave_usage");

  await collection.updateOne(
    { month },
    { $setOnInsert: { month, count: 0 } },
    { upsert: true }
  );

  const usage = await collection.findOne({ month });
  if (!usage || typeof usage.count !== "number") {
    return false;
  }

  if (usage.count >= BRAVE_MONTHLY_LIMIT) {
    return false;
  }

  const incrementResult = await collection.updateOne(
    { month, count: { $lt: BRAVE_MONTHLY_LIMIT } },
    { $inc: { count: 1 } }
  );

  return incrementResult.modifiedCount === 1;
}

async function buildBravePrompt(prompt) {
  try {
    const response = await axios.get(BRAVE_API_URL, {
      headers: {
        "X-Subscription-Token": process.env.BRAVE_API_KEY,
      },
      params: {
        q: prompt,
        count: BRAVE_COUNT,
        country: BRAVE_COUNTRY,
        search_lang: BRAVE_LANGUAGE,
      },
      timeout: 15000,
    });

    const snippets = collectBraveSnippets(response?.data);
    if (!snippets.length) {
      return null;
    }

    const lines = ["Real-time data:"];
    for (const snippet of snippets) {
      if (snippet.title) {
        lines.push(`Title: ${snippet.title}`);
      }
      if (snippet.description) {
        lines.push(`Description: ${snippet.description}`);
      }
    }

    lines.push("", "Now answer:", prompt);
    return lines.join("\n");
  } catch (error) {
    if (error?.response?.status === 429) {
      return null;
    }
    return null;
  }
}

async function enhancePrompt(prompt) {
  const safePrompt = typeof prompt === "string" ? prompt.trim() : "";
  if (!safePrompt) {
    return {
      finalPrompt: "",
      braveUsed: false,
    };
  }

  if (!shouldUseBrave(safePrompt)) {
    return {
      finalPrompt: safePrompt,
      braveUsed: false,
    };
  }

  const braveAllowed = await canUseBraveAndIncrement();
  if (!braveAllowed) {
    return {
      finalPrompt: safePrompt,
      braveUsed: false,
    };
  }

  const bravePrompt = await buildBravePrompt(safePrompt);
  if (!bravePrompt) {
    return {
      finalPrompt: safePrompt,
      braveUsed: false,
    };
  }

  return {
    finalPrompt: bravePrompt,
    braveUsed: true,
  };
}

module.exports = {
  enhancePrompt,
};
