import { Category, CategoryModel } from "../models/category.model";

const categoriesServices = {
  create: async (category: Category) => {
    await CategoryModel.create(category);
  },