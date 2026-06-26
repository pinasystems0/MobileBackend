const { sendInAppNotification } = require("./services/supabaseNotificationService");

async function test() {
  await sendInAppNotification({
    userId: "anjalivish06@gmail.com",
    type: "ai_result",
    title: "🔥 FINAL TEST",
    message: "Push aa gaya kya?",
  });
}

test();