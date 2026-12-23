import { Category, CategoryModel } from "../models/category.model.js";
import { Types } from "mongoose";
import { ProductModel } from "../models/product.model.js";

const NAME_COLLATION = { locale: "es", strength: 1 } as const;

type CategoryChanges = Partial<
	Pick<Category, "name" | "description" | "isActive" | "parent_id" | "subcategories">
>;


const categoriesServices = {
  create: async (category: Category) => {
    return await CategoryModel.create(category);
  },
  getById: async (id: string) => {
    return await CategoryModel.findById(id);
  },
  findByName: async (name: string, excludeId?: string) => {
    const filter: Record<string, unknown> = { name };
    if (excludeId) filter._id = { $ne: new Types.ObjectId(excludeId) };
    return await CategoryModel.findOne(filter).collation(NAME_COLLATION);
  },
  update: async (id: string, changes: CategoryChanges) => {
    return await CategoryModel.findByIdAndUpdate(id, changes, {
      returnDocument: "after",
      runValidators: true,
    });
  },
  list: async (onlyActive: boolean) => {
    return await CategoryModel.find(onlyActive ? { isActive: true } : {}).sort({
      name: 1,
    });
  },
  countProducts: async (id: string): Promise<number> => {
    return await ProductModel.countDocuments({ category_id: id });
  },
  deleteById: async (id: string) => {
    await CategoryModel.findByIdAndDelete(id);
  },
  markPendingDeletion: async (id: string, requestedBy: string, reason: string) =>
    CategoryModel.findByIdAndUpdate(
      id,
      {
        isActive: false,
        pendingDeletion: true,
        pendingDeletionRequestedAt: new Date(),
        pendingDeletionRequestedBy: requestedBy,
        pendingDeletionReason: reason,
      },
      { returnDocument: "after", runValidators: true },
    ),
};

export type { CategoryChanges };
export { categoriesServices };
