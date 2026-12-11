const http = require("node:http");
const { handleRequest } = require("./app");

const port = Number(process.env.PORT || 3000);
http.createServer(handleRequest).listen(port, () => console.log(`Learn to Play is running at http://localhost:${port}`));
