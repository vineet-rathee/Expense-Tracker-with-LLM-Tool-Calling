require("dotenv").config();
const app = require("./src/app");
require("./src/mongoose");

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
