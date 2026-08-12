const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const chatBox = document.querySelector("#chat-box");

form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const message = input.value.trim();
    if (message === "") return;
    const div = document.createElement("div");
    div.classList.add("message", "user-message");
    div.innerHTML = `
        <span class="sender">You</span>
        <p>${message}</p>
    `;
    chatBox.appendChild(div);
    input.value = "";
    chatBox.scrollTop = chatBox.scrollHeight;

    const response = await fetch("/chat", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            message: message
        })
    });

    const data = await response.json();
    const aiDiv = document.createElement("div");
    aiDiv.classList.add("message", "ai-message");
    aiDiv.innerHTML = `
        <span class="sender">AI</span>
        <p>${data.reply}</p>
    `;
    chatBox.appendChild(aiDiv);
    chatBox.scrollTop = chatBox.scrollHeight;
});