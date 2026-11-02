import { z } from 'zod';

// zod v4 implements Standard Schema natively, so the schema can be passed
// straight to .json(). In TypeScript the return type is inferred from it.
export const userSchema = z
  .object({
    id: z.number(),
    name: z.string(),
  })
  .transform((user) => ({ ...user, displayName: user.name.toUpperCase() }));
