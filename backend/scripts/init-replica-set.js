/**
 * Initialises a single-node replica set on the local MongoDB (the equivalent of `rs.initiate()`),
 * then waits until it is writable. Idempotent: does nothing if the set is already initialised.
 *
 * Usage: node scripts/init-replica-set.js [replSetName] [host:port]
 *   (or: npm run db:init-replset)
 * mongod must already be running with `replication.replSetName` set (see enable-replica-set.ps1).
 */
const { MongoClient } = require('mongodb');

const name = process.argv[2] || 'rs0';
const host = process.argv[3] || '127.0.0.1:27017';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const client = new MongoClient(`mongodb://${host}/?directConnection=true`, { serverSelectionTimeoutMS: 15000 });
  await client.connect();
  const admin = client.db('admin');
  try {
    const hello = await admin.command({ hello: 1 });
    if (hello.setName) {
      console.log(`Replica set "${hello.setName}" is already initialised.`);
    } else {
      try {
        await admin.command({ replSetInitiate: { _id: name, members: [{ _id: 0, host }] } });
        console.log(`Initiated replica set "${name}" with member ${host}.`);
      } catch (err) {
        if (err.codeName === 'NoReplicationEnabled') {
          throw new Error(
            `mongod at ${host} is running without replication. Add "replication: replSetName: ${name}" ` +
              'to mongod.cfg and restart the service (scripts/enable-replica-set.ps1 does this).',
          );
        }
        if (err.codeName !== 'AlreadyInitialized') throw err;
      }
    }
    // An election takes a few seconds; wait until the node is primary.
    for (let i = 0; i < 30; i++) {
      const h = await admin.command({ hello: 1 });
      if (h.isWritablePrimary) {
        console.log(`Ready: "${h.setName}" is PRIMARY. Use MONGODB_URI=mongodb://${host}/hotel?replicaSet=${h.setName}`);
        return;
      }
      await sleep(1000);
    }
    throw new Error('Timed out waiting for the node to become PRIMARY.');
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
