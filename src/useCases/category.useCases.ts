import { Category } from "../models/category.model.js";
import { categoriesServices, CategoryChanges } from "../services/category.service.js";


function isDuplicateKeyError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}

const categoryUseCases = {
list: async (includeInactive: boolean) => {
    return await categoriesServices.list(!includeInactive);
},
getById: async (id: string, canSeeInactive: boolean) => {
    const categoryFound = await categoriesServices.getById(id);
    if (!categoryFound || (!categoryFound.isActive && !canSeeInactive)) {
    throw new Error("CATEGORY-NOT-FOUND");
    }
    return categoryFound;
},
create: async (category: Pick<Category, "name"> & CategoryChanges) => {
    const categoryExists = await categoriesServices.findByName(category.name);
    if (categoryExists) {
    throw new Error("CATEGORY-ALREADY-EXISTS");
    }
    try {
    return await categoriesServices.create(category as Category);
    } catch (error) {
    if (isDuplicateKeyError(error)) throw new Error("CATEGORY-ALREADY-EXISTS");
    throw error;
    }
},
update: async (id: string, changes: CategoryChanges) => {
    const categoryFound = await categoriesServices.getById(id);
    if (!categoryFound) {
    throw new Error("CATEGORY-NOT-FOUND");
    }
    if (changes.name) {
      
    const nameTaken = await categoriesServices.findByName(changes.name, id);
    if (nameTaken) {
        throw new Error("CATEGORY-ALREADY-EXISTS");
    }
    }
    try {
    const updated = await categoriesServices.update(id, changes);
    if (!updated) throw new Error("CATEGORY-NOT-FOUND");
    return updated;
    } catch (error) {
    if (isDuplicateKeyError(error)) throw new Error("CATEGORY-ALREADY-EXISTS");
    throw error;
    }
  },
  
deleteById: async (id: string) => {
    const categoryFound = await categoriesServices.getById(id);
    if (!categoryFound) {
    throw new Error("CATEGORY-NOT-FOUND");
    }
    const productsCount = await categoriesServices.countProducts(id);
    if (productsCount > 0) {
    throw new Error("CATEGORY-HAS-PRODUCTS");
    }
    await categoriesServices.deleteById(id);
  },
};

export { categoryUseCases };
