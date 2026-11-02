import assert from 'node:assert/strict';
import { laihui, ValidationError } from 'laihui';
import { userSchema } from './schema.mjs';
import { startServer } from './server.mjs';

const server = await startServer();
const api = laihui(server.url);

try {
  // 1. Valid payload: validated and transformed by the zod schema.
  const user = await api.get('/users/1').json(userSchema);
  assert.deepEqual(user, { id: 1, name: 'Alice', displayName: 'ALICE' });
  console.log('✓ valid payload:', user);

  // 2. Invalid payload: throws ValidationError with zod issues.
  const error = await api
    .get('/users/bad')
    .json(userSchema)
    .catch((caught) => caught);
  assert.ok(error instanceof ValidationError);
  assert.equal(error.issues.length, 1);
  assert.deepEqual(error.issues[0].path, ['id']);
  console.log('✓ invalid payload rejected:', error.issues);

  // 3. Invalid schema object: throws a clear TypeError.
  const typeError = await api
    .get('/users/1')
    .json({})
    .catch((caught) => caught);
  assert.ok(typeError instanceof TypeError);
  assert.match(typeError.message, /~standard/);
  console.log('✓ invalid schema rejected:', typeError.message);

  // 4. No schema: the original .json() behaviour is unchanged.
  const raw = await api.get('/users/raw').json();
  assert.deepEqual(raw, { id: 2, name: 'Bob' });
  console.log('✓ plain .json() still works:', raw);

  console.log('\nAll Standard Schema examples passed.');
} finally {
  await server.close();
}
