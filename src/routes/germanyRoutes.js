const express = require("express");

const GermanyFinancialProof = require("../models/germany/germanyFinancialProof");
const GermanySOP = require("../models/germany/GermanySOP");
const deductCreditsByFunctionality = require("../utils/deductCreditsByFunctionality");
const buildSessionUser = require("../utils/buildSessionUser");
const router = express.Router();

function withAuthenticatedUserData(req) {
  return {
    ...req.body,
    userId: req.userId,
    createdAt: new Date(),
  };
}

function insufficientBalance(res, error) {
  return res.status(402).json({
    success: false,
    error: "INSUFFICIENT_BALANCE",
    message: "Insufficient balance",
    requiredCredits: error.requiredCredits,
    currentBalance: error.currentBalance,
    functionality: error.functionality,
  });
}

router.post("/financial-summary", async (req, res) => {
  try {
    const creditResult = await deductCreditsByFunctionality(
      req.userId,
      req.body.functionality || "germany_diploma_12"
    );
    const saved = await GermanyFinancialProof.saveFinancialSummary(
      withAuthenticatedUserData(req)
    );

    return res.status(201).json({
      success: true,
      message: "Financial summary saved successfully",
      id: saved.insertedId,
      deductedCredits: creditResult.deductedCredits,
      remainingBalance: creditResult.remainingBalance,
      sessionUser: buildSessionUser(creditResult.user),
    });
  } catch (error) {
    if (error.code === "INSUFFICIENT_BALANCE") {
      return insufficientBalance(res, error);
    }

    console.error("Error saving financial summary:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

router.post("/sponsorship", async (req, res) => {
  try {
    const creditResult = await deductCreditsByFunctionality(
      req.userId,
      req.body.functionality || "germany_ug"
    );
    const saved = await GermanyFinancialProof.saveSponsorship(
      withAuthenticatedUserData(req)
    );

    return res.status(201).json({
      success: true,
      message: "Sponsorship saved successfully",
      id: saved.insertedId,
      deductedCredits: creditResult.deductedCredits,
      remainingBalance: creditResult.remainingBalance,
      sessionUser: buildSessionUser(creditResult.user),
    });
  } catch (error) {
    if (error.code === "INSUFFICIENT_BALANCE") {
      return insufficientBalance(res, error);
    }

    console.error("Error saving sponsorship:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

router.get("/financial-summary/:userId", async (req, res) => {
  try {
    if (req.params.userId !== req.userId) {
      return res.status(403).json({ error: "Unauthorized access" });
    }
    const result = await GermanyFinancialProof.getFinancialSummaryByUserId(
      req.params.userId
    );

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("Error loading financial summary:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

router.get("/sponsorship/:userId", async (req, res) => {
  try {
    if (req.params.userId !== req.userId) {
      return res.status(403).json({ error: "Unauthorized access" });
    }
    const result = await GermanyFinancialProof.getSponsorshipByUserId(
      req.params.userId
    );

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("Error loading sponsorship:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

router.get("/all/:userId", async (req, res) => {
  try {
    if (req.params.userId !== req.userId) {
      return res.status(403).json({ error: "Unauthorized access" });
    }
    const results = await GermanyFinancialProof.getAllByUserId(req.params.userId);

    return res.status(200).json({
      success: true,
      data: results,
    });
  } catch (error) {
    console.error("Error loading Germany financial proofs:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

router.post("/save-sop", async (req, res) => {
  try {
    const creditResult = await deductCreditsByFunctionality(
      req.userId,
      req.body.functionality || "germany_pg"
    );
    const saved = await GermanySOP.saveSOP(withAuthenticatedUserData(req));

    return res.status(201).json({
      success: true,
      message: "SOP saved successfully",
      id: saved.insertedId,
      deductedCredits: creditResult.deductedCredits,
      remainingBalance: creditResult.remainingBalance,
      sessionUser: buildSessionUser(creditResult.user),
    });
  } catch (error) {
    if (error.code === "INSUFFICIENT_BALANCE") {
      return insufficientBalance(res, error);
    }

    console.error("Error saving SOP:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

router.get("/sop/:userId", async (req, res) => {
  try {
    if (req.params.userId !== req.userId) {
      return res.status(403).json({ error: "Unauthorized access" });
    }
    const result = await GermanySOP.getByUserId(req.params.userId);

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("Error loading SOP:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

router.get("/sops/:userId", async (req, res) => {
  try {
    if (req.params.userId !== req.userId) {
      return res.status(403).json({ error: "Unauthorized access" });
    }
    const results = await GermanySOP.getAllByUserId(req.params.userId);

    return res.status(200).json({
      success: true,
      data: results,
    });
  } catch (error) {
    console.error("Error loading SOPs:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

module.exports = router;

