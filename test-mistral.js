require("dotenv").config();

const { Mistral } = require("@mistralai/mistralai");

async function main() {
    const client = new Mistral({
        apiKey: process.env.MISTRAL_API_KEY,
    });

    const response = await client.chat.complete({
        model: process.env.MISTRAL_MODEL,
        messages: [
            {
                role: "user",
                content: "Say only: Connection successful"
            }
        ]
    });

    console.log(response.choices[0].message.content);
}

main().catch(console.error);