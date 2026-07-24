const express = require("express");

const PricingMaster = require("../models/PricingMaster");

const router = express.Router();

const GST_RATE = Number(process.env.CHECKOUT_GST_RATE ?? 0.18); // 18% default

function safeNumber(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

async function getPlanByIdOrPricingMasterId(id) {
  const raw = String(id || "").trim();
  if (!raw) return null;

  // Try Mongo _id first
  const byMongoId = await PricingMaster.findById(raw).lean().catch(() => null);
  if (byMongoId) return byMongoId;

  // Then try pricing_master_id (numeric)
  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) return null;

  const byPricingMasterId = await PricingMaster.findOne({
    pricing_master_id: numeric,
  }).lean();

  return byPricingMasterId;
}

function mapToSubscriptionResponse(plan) {
  return {
    plan: {
      id: plan?._id,
      planName: plan?.pricing_plan_name ?? "",
      validity: safeNumber(plan?.validity, 0),
      creditLimit: safeNumber(plan?.credit_limit, 0),
      creditsPerUnit: safeNumber(plan?.credits_per_unit, 0),
      functionality: plan?.functionality ?? "",
      benefits: [], // No dedicated benefits field exists in PricingMaster currently
    },
    pricing: {
      price: safeNumber(plan?.price, 0),
      // Placeholder for future breakdowns (e.g., basePrice, platformFee, etc.)
    },
  };
}

router.get("/subscription/:id", async (req, res) => {
  try {
    const plan = await getPlanByIdOrPricingMasterId(req.params.id);

    if (!plan) {
      return res.status(404).json({
        success: false,
        message: "Subscription plan not found",
      });
    }

    const mapped = mapToSubscriptionResponse(plan);

    return res.json({
      success: true,
      ...mapped,
      description: plan?.comments ?? "",
      // Keep response aligned with requested structure
      // GET /subscription/:id should return fields listed in the prompt
      // (We include them at top-level for frontend convenience)
      planDetails: {
        planName: mapped.plan.planName,
        description: mapped.description,
        validity: mapped.plan.validity,
        creditLimit: mapped.plan.creditLimit,
        creditsPerUnit: mapped.plan.creditsPerUnit,
        functionality: mapped.plan.functionality,
        benefits: mapped.plan.benefits,
        price: mapped.pricing.price,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

router.get("/checkout/:planId", async (req, res) => {
  try {
    const plan = await getPlanByIdOrPricingMasterId(req.params.planId);

    if (!plan) {
      return res.status(404).json({
        success: false,
        message: "Plan not found",
      });
    }

    const basePrice = safeNumber(plan?.price, 0);

    const taxes = safeNumber(basePrice * GST_RATE, 0);
    const gst = taxes; // currently GST == taxes

    // discount currently calculated through coupon endpoint only
    const discount = 0;
    const total = basePrice + taxes - discount;

    return res.json({
      success: true,
      plan: {
        id: plan?._id,
        planName: plan?.pricing_plan_name ?? "",
        validity: safeNumber(plan?.validity, 0),
        creditLimit: safeNumber(plan?.credit_limit, 0),
        creditsPerUnit: safeNumber(plan?.credits_per_unit, 0),
        functionality: plan?.functionality ?? "",
        benefits: [],
      },
      pricing: {
        price: basePrice,
      },
      taxes: {
        gst,
        totalTaxes: taxes,
      },
      gst: gst,
      discount: discount,
      total: total,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

router.post("/coupon/apply", async (req, res) => {
  try {
    const { couponCode, planId } = req.body || {};

    const code = String(couponCode || "").trim().toUpperCase();
    const resolvedPlanId = String(planId || "").trim();

    if (!resolvedPlanId) {
      return res.status(400).json({
        success: false,
        message: "planId is required",
      });
    }

    const plan = await getPlanByIdOrPricingMasterId(resolvedPlanId);
    if (!plan) {
      return res.status(404).json({
        success: false,
        message: "Plan not found",
      });
    }

    const basePrice = safeNumber(plan?.price, 0);
    const taxes = safeNumber(basePrice * GST_RATE, 0);

    // Simple, replaceable coupon mapping (no DB yet)
    let discount = 0;
    if (code === "WELCOME10") discount = basePrice * 0.10;
    if (code === "STUDENT15") discount = basePrice * 0.15;

    const updatedTotal = basePrice + taxes - discount;

    return res.json({
      success: true,
      discount,
      updatedTotal,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

module.exports = router;

