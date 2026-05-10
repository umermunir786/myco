import { useState, useEffect, useMemo } from "react";
import { Eye, EyeIcon, EyeOff, EyeOffIcon } from "lucide-react";
import { Card, CardBody } from "@heroui/react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import type { Category } from "../ulits/staticData";
import { StorageService } from "../ulits/storageService";

export default function SettingsPage() {
  const [openCategoryId, setOpenCategoryId] = useState<string | null>(null);
  const navigate = useNavigate();
  const [categoriesData, setCategoriesData] = useState<Category[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState<string>(""); // For password input
  const [isPasswordCorrect, setIsPasswordCorrect] = useState<boolean>(false); // To track password status // Show password modal on first load

  const handleCategoryClick = (categoryId: string) => {
    setOpenCategoryId((prevId) => (prevId === categoryId ? null : categoryId));
  };

  useEffect(() => {
    const loadCategoriesData = async () => {
      try {
        const data = await StorageService.getCategorySettings();
        if (data) {
          setCategoriesData(data);
        }
      } catch (error) {
        console.error("Failed to load categories data:", error);
      }
    };

    loadCategoriesData();
  }, []);
  

  // Filter to only show visible categories and products
  const visibleCategories = useMemo(() => {
    return categoriesData
      .filter((category) => category.is_visible === true)
      .map((category) => ({
        ...category,
        products: category.products.filter((product) => product.is_visible === true)
      }));
  }, [categoriesData]);

  const toggleCategory = async (categoryId: string) => {
    const index = categoriesData.findIndex(
      (category) => category.id === categoryId
    );
    const updatedData = [...categoriesData];
    updatedData[index].enabled = !updatedData[index].enabled;
    
    try {
      await StorageService.setCategorySettings(updatedData);
      setCategoriesData(updatedData);
    } catch (error) {
      console.error("Failed to save category settings:", error);
      toast.error("Failed to save settings");
    }
  };

  const toggleSubcategory = async (categoryId: string, subcategoryId: string) => {
    const updated = [...categoriesData];
    const categoryIndex = updated.findIndex((cat) => cat.id === categoryId);
    const subIndex = updated[categoryIndex].products.findIndex(
      (sub) => sub.id === subcategoryId
    );

    const sub = updated[categoryIndex].products[subIndex];
    updated[categoryIndex].products[subIndex] = {
      ...sub,
      enabled: !sub.enabled,
    };

    try {
      await StorageService.setCategorySettings(updated);
      setCategoriesData(updated);
    } catch (error) {
      console.error("Failed to save subcategory settings:", error);
      toast.error("Failed to save settings");
    }
  };

  const handlePasswordSubmit = async () => {
    try {
      const correctPassword = await StorageService.getPassword();
      if (password === correctPassword) {
        setIsPasswordCorrect(true);
      } else {
        toast.dismiss(); // Dismiss any active toasts
        toast.error(
          password === ""
            ? "Enter password"
            : "Incorrect password. Please try again."
        );
      }
    } catch (error) {
      console.error("Failed to verify password:", error);
      toast.error("Failed to verify password. Please try again.");
    }
  };
  console.log("deployment");

  if (!isPasswordCorrect) {
    return (
      <div className="fixed inset-0 flex justify-center items-center bg-gray-200 bg-opacity-50">
        <div className="bg-white py-12 px-[28px] rounded-3xl shadow-md max-w-sm w-full relative">
          <img
            src="/cross.png"
            alt="cross"
            width={10}
            height={10}
            className="absolute right-[28px] top-5 cursor-pointer"
            onClick={() => navigate("/")}
          />
          <h2 className="text-base text-[#484848] font-semibold mb-2">
            Password
          </h2>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              className="w-full p-2 mb-4 border border-[#48484833] rounded-md placeholder:text-[#48484833] placeholder:text-sm"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {showPassword ? (
              <EyeIcon
                className="absolute top-3 right-3"
                size={16}
                onClick={() => setShowPassword(!showPassword)}
              />
            ) : (
              <EyeOffIcon
                className="absolute top-3 right-3"
                size={16}
                onClick={() => setShowPassword(!showPassword)}
              />
            )}
          </div>
          <button
            onClick={handlePasswordSubmit}
            className="w-full bg-[#005F9E] text-white p-2 text-base font-medium rounded-md cursor-pointer"
          >
            Submit
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 border-t-1 border-[#0000000D]">
      {/* Settings Content */}
      <div className="md:px-[160px] px-6 py-12">
        {/* Page Header */}
        <div className="mb-8 sm:mb-12">
          <h1 className="text-[28px] font-bold text-[#005F9E] mb-4">
            Settings
          </h1>
          <p className="text-base sm:text-lg text-[#005F9E]">
            Manage product categories and their visibility on the category
            wheel.
          </p>
        </div>

        {/* Categories Section */}
        <Card className="bg-white shadow-sm rounded-xl">
          <CardBody className="p-0">
            {/* Section Header */}
            <div className="bg-[#005F9E1A] px-6 py-4">
              <h2 className="text-[22px] font-medium text-[#005F9E]">
                Existing Categories
              </h2>
            </div>

            {/* Categories List */}
            <div className="px-3 md:px-6 py-5 rounded-b-xl">
              {visibleCategories.map((category) => {
                return (
                  <div key={category.id}>
                    {/* Category Row */}
                    <div
                      className="px-3 md:px-6 py-6 flex items-center justify-between hover:bg-gray-50 transition-colors mb-2 rounded-xl"
                      style={{ boxShadow: "0px 2px 20px 0px #00000014" }}
                      onClick={() => handleCategoryClick(category.id)}
                    >
                      <div className="flex items-center gap-2">
                        {/* Category Icon */}
                        <div
                          className="w-8 h-8 md:w-12 md:h-12 rounded-full flex items-center justify-center text-white font-bold text-lg"
                          style={{ backgroundColor: "#005F9E" }}
                        >
                          {category?.name?.slice(0, 1)}
                        </div>

                        {/* Category Info */}
                        <div>
                          <h3 className="text-lg font-medium text-[#005F9E]">
                            {category?.name}
                          </h3>
                          <p className="text-sm text-[#48484880]">
                            High-precision syringes for medical applications
                          </p>
                        </div>
                      </div>

                      {/* Visibility Toggle */}
                      <div className="flex items-center gap-[26px]">
                        <button
                          onClick={() => toggleCategory(category.id)}
                          className={`p-2 rounded-lg transition-colors ${
                            category.enabled
                              ? "text-green-600 hover:bg-green-50"
                              : "text-gray-400 hover:bg-gray-100"
                          }`}
                          title={
                            category.enabled ? "Hide category" : "Show category"
                          }
                        >
                          {category.enabled ? (
                            <Eye className="w-6 h-6 cursor-pointer" />
                          ) : (
                            <EyeOff className="w-6 h-6 cursor-pointer" />
                          )}
                        </button>
                        <img
                          className="hidden md:flex cursor-pointer"
                          src="/down.png"
                          width={15}
                          height={15}
                        />
                      </div>
                    </div>

                    {/* Subcategories */}
                    <div
                      style={{ boxShadow: "0px 2px 20px 0px #00000014" }}
                      className={`
    overflow-hidden transition-all duration-500 ease-in-out mb-3
    ${
      openCategoryId === category.id
        ? "max-h-[500px] opacity-100"
        : "max-h-0 opacity-0"
    }
  `}
                    >
                      <div className="space-y-2 py-2 max-h-[300px] overflow-y-auto">
                        {category?.products?.length > 0 ? (
                          category.products?.map((sub) => (
                            <div
                              key={sub.id}
                              className="px-6 py-5 flex items-center justify-between rounded-lg text-[#484848] text-lg font-medium last:border-none border-b-1 border-[#4848481A]"
                            >
                              <span>{sub.name}</span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleSubcategory(category.id, sub.id);
                                }}
                                className={`p-1 rounded-md transition-colors ${
                                  sub.enabled
                                    ? "text-green-600 hover:bg-green-50 cursor-pointer"
                                    : "text-gray-400 hover:bg-gray-100 cursor-pointer"
                                }`}
                                title={
                                  sub.enabled
                                    ? "Hide subcategory"
                                    : "Show subcategory"
                                }
                              >
                                {sub.enabled ? (
                                  <Eye className="w-5 h-5" />
                                ) : (
                                  <EyeOff className="w-5 h-5" />
                                )}
                              </button>
                            </div>
                          ))
                        ) : (
                          <div className="text-center">No Product Found</div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
