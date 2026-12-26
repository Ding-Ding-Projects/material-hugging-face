# Configuration

![The settings that every Hugging Face tool on this computer shares](../pictures/configuration.webp)

The Hugging Face tools on a computer read their settings from environment variables. The Configuration page shows each one as a control, with its usual value and what it does.

- A value set here is used by this app.
- **Also set in the environment** means that another program set it. Your choice here wins inside this app only.
- **Use elsewhere** writes your choices as lines for a terminal, a `.env` file or a Dockerfile. Tokens are never part of them.
