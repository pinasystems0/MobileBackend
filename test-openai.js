require("dotenv").config();

const { generate } = require("./src/services/chatbot/LLMService"); // adjust the path

(async () => {
  const response = await generate("Say only: Connection successful");
  console.log(response);
})();
