// DynamoDB access helpers.
const { PutCommand, GetCommand, ScanCommand, QueryCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");
const { ddb } = require("./lib");

const GROUPS = process.env.GROUPS_TABLE;
const JOBS = process.env.JOBS_TABLE;
const PMRS = process.env.PMRS_TABLE;

async function put(table, item) {
  await ddb.send(new PutCommand({ TableName: table, Item: item }));
  return item;
}
async function get(table, id) {
  const r = await ddb.send(new GetCommand({ TableName: table, Key: { id } }));
  return r.Item || null;
}
async function byGroup(table, groupId) {
  const r = await ddb.send(new QueryCommand({
    TableName: table,
    IndexName: "byGroup",
    KeyConditionExpression: "groupId = :g",
    ExpressionAttributeValues: { ":g": groupId },
  }));
  return r.Items || [];
}
async function scanAll(table) {
  const r = await ddb.send(new ScanCommand({ TableName: table }));
  return r.Items || [];
}

module.exports = {
  GROUPS, JOBS, PMRS,
  put, get, byGroup, scanAll,

  async findGroupByDate(productionDate) {
    const r = await ddb.send(new QueryCommand({
      TableName: GROUPS,
      IndexName: "byDate",
      KeyConditionExpression: "productionDate = :d",
      ExpressionAttributeValues: { ":d": productionDate },
    }));
    return (r.Items && r.Items[0]) || null;
  },

  async setPactNumber(table, id, field, value) {
    await ddb.send(new UpdateCommand({
      TableName: table,
      Key: { id },
      UpdateExpression: "SET #f = :v, pactStatus = :s",
      ExpressionAttributeNames: { "#f": field },
      ExpressionAttributeValues: { ":v": value, ":s": "posted" },
    }));
  },
};
