// Shared helpers for the Lambda handlers.
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient } = require("@aws-sdk/lib-dynamodb");

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
};

function ok(body, statusCode = 200) {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify(body) };
}

function fail(statusCode, message) {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify({ error: message }) };
}

function parseBody(event) {
  if (!event.body) return {};
  try {
    return JSON.parse(event.body);
  } catch {
    throw new Error("Invalid JSON body");
  }
}

function uuid() {
  // RFC4122 v4, no external dep.
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (c ^ (require("crypto").randomBytes(1)[0] & (15 >> (c / 4)))).toString(16)
  );
}

module.exports = { ddb, ok, fail, parseBody, uuid };
