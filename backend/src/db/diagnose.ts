import mongoose from 'mongoose';

/**
 * Turns the driver's long "server selection" topology dump into a clear, actionable message.
 * Called only after connecting has already failed.
 */
export async function explainConnectionFailure(uri: string, original: unknown): Promise<Error> {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return new Error(`MONGODB_URI is not a valid connection string: ${uri}`);
  }
  if (parsed.protocol === 'mongodb+srv:') return asError(original); // Atlas: the driver's message is already specific.

  const host = parsed.host.split(',')[0] ?? '127.0.0.1:27017';
  const wantedSet = parsed.searchParams.get('replicaSet');

  const probe = new mongoose.mongo.MongoClient(`mongodb://${host}/?directConnection=true`, { serverSelectionTimeoutMS: 3000 });
  try {
    await probe.connect();
    const hello = await probe.db('admin').command({ hello: 1 });
    const actualSet = (hello.setName as string | undefined) ?? null;

    if (wantedSet && !actualSet) {
      return new Error(
        [
          `MongoDB at ${host} is running as a STANDALONE server, but this app needs a replica set`,
          `("${wantedSet}") because bookings use transactions to prevent double-booking.`,
          '',
          'Fix (one time), from an Administrator PowerShell in the backend folder:',
          '  powershell -ExecutionPolicy Bypass -File .\\scripts\\enable-replica-set.ps1',
          'then:  npm run seed   and   npm run dev',
          '',
          'Or, with no admin rights needed, use the built-in dev database instead:',
          '  npm run dev:local     (it picks a free port automatically and seeds itself)',
        ].join('\n'),
      );
    }
    if (wantedSet && actualSet && wantedSet !== actualSet) {
      return new Error(`MongoDB at ${host} belongs to replica set "${actualSet}", but MONGODB_URI asks for "${wantedSet}". Update replicaSet= in MONGODB_URI.`);
    }
    if (actualSet && hello.isWritablePrimary === false && !hello.secondary) {
      return new Error(`Replica set "${actualSet}" at ${host} has no primary yet. Run  npm run db:init-replset  and try again.`);
    }
    return asError(original);
  } catch {
    return new Error(
      [
        `No MongoDB is reachable at ${host}.`,
        '- If MongoDB is installed as a Windows service, start it:  Start-Service MongoDB  (Administrator)',
        '- Or run the built-in dev database instead:  npm run dev:local',
      ].join('\n'),
    );
  } finally {
    await probe.close().catch(() => undefined);
  }
}

function asError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}
