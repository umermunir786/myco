"use client";
import { useState, useEffect } from "react";
import { ExternalLink, ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Card, CardBody, Link } from "@heroui/react";
import { useNavigate } from "react-router-dom";
import type { Category, Product } from "../ulits/staticData";
import { StorageService } from "../ulits/storageService";
import { OfflineImage } from "./OfflineImage";

interface ProductListingPageProps {
  categoryId: string;
}

export default function ProductListingPage({
  categoryId,
}: ProductListingPageProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const [mounted, setMounted] = useState(false);
  const [updatedCategories, setUpdatedCategories] = useState<Category[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const categories = await StorageService.getCategorySettings();
        if (categories) {
          setUpdatedCategories(categories);
        }
      } catch (error) {
        console.error("Failed to load categories:", error);
      } finally {
        setMounted(true);
      }
    };

    loadCategories();
  }, []);

  if (!mounted) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-lg">Loading...</div>
      </div>
    );
  }

  const category = updatedCategories?.find(
    (category: Category) => category?.id == categoryId
  );
  if (!category) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">
            Category not found
          </h1>
          <p className="text-gray-600 mb-4">
            Category "{categoryId}" does not exist.
          </p>
          <Link href="/" className="text-blue-600 hover:text-blue-800">
            Return to Home
          </Link>
        </div>
      </div>
    );
  }

  const categoryData = category;
  const itemsPerPage = 6;

  const totalItems = categoryData?.products?.filter(
    (data: Product) => data?.enabled == true
  )?.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, totalItems);

  // Get products for current page
  const paginatedProducts = categoryData?.products
    ?.filter((data: Product) => data?.enabled != false)
    ?.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // Generate page numbers for pagination
  const getPageNumbers = () => {
    const pages = [];
    const maxVisiblePages = 5;

    if (totalPages <= maxVisiblePages) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      if (currentPage <= 3) {
        for (let i = 1; i <= 4; i++) {
          pages.push(i);
        }
        pages.push("...");
        pages.push(totalPages);
      } else if (currentPage >= totalPages - 2) {
        pages.push(1);
        pages.push("...");
        for (let i = totalPages - 3; i <= totalPages; i++) {
          pages.push(i);
        }
      } else {
        pages.push(1);
        pages.push("...");
        for (let i = currentPage - 1; i <= currentPage + 1; i++) {
          pages.push(i);
        }
        pages.push("...");
        pages.push(totalPages);
      }
    }

    return pages;
  };

  const pageNumbers = getPageNumbers();

  return (
    <div className="min-h-screen bg-gray-50 border-t-1 border-[#0000000D]">
      <div className="bg-white">
        <div className="px-6 lg:px-[160px] py-8">
          <div className="flex items-center text-sm text-gray-500">
            <button
              onClick={() => navigate("/")}
              className="md:text-lg font-medium cursor-pointer"
            >
              Home
            </button>
            <ChevronRight className="w-5 h-5 mx-2" />
            <span className="text-[#005F9E] md:text-lg font-medium capitalize">
              {category?.name}
            </span>
          </div>
        </div>
      </div>
      {/* Header Section */}
      <div className="bg-[#005F9E0D] py-16 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-[40px] font-bold text-[#005F9E] mb-3">
            {category?.name}
          </h1>
          <p className="text-lg text-[#005F9E]">
            {category?.short_description}
          </p>
        </div>
      </div>

      {/* Products Grid */}
      <div className=" px-6 lg:px-[160px] py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {paginatedProducts?.map((product: Product) => (
            <div  onClick={() => {
              navigate(`/${categoryId}/${product.id}`);
            }}>
            <Card
              key={product.id}
              className="bg-white p-0 rounded-2xl"
              style={{ boxShadow: "0px 2px 20px 0px #00000014" }}
            >
              <CardBody className="p-0 cursor-pointer group">
                {/* Image with Hover Button Overlay */}
                <div className="relative bg-gray-50 flex justify-center items-center rounded-b-2xl w-full overflow-hidden">
                  <OfflineImage
                    src={product?.image}
                    alt={product?.name}
                    className="object-contain max-w-full max-h-full transition-transform duration-300 group-hover:scale-105"
                    fallbackSrc="/placeholder.svg"
                  />

                  <div className="absolute inset-0 w-full flex items-end justify-center bottom-0 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer duration-300">
                    <Button
                      onPress={() => {
                        navigate(`/${categoryId}/${product.id}`);
                      }}
                      className="bg-[#005F9E] text-white px-4 py-2 rounded-b-2xl w-full font-medium cursor-pointer"
                    >
                      View Product
                    </Button>
                  </div>
                </div>

                {/* Product Info */}
                <div className="p-5">
                  <div className="flex items-center justify-between">
                    <h3
                      className="text-lg font-semibold text-[#484848] leading-tight pr-2"
                      onClick={() => navigate(`/${categoryId}/${product?.id}`)}
                    >
                      {product?.name}
                    </h3>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-2 p-1 text-gray-400 hover:text-gray-600 flex-shrink-0 cursor-pointer"
                      onPress={() => navigate(`/${categoryId}/${product?.id}`)}
                    >
                      <ExternalLink className="w-5 h-5" />
                    </Button>
                  </div>

                  <p className="text-base text-[#005F9E] mb-2">
                    SKU: {product?.sku}
                  </p>
                  {/* <Tooltip
                    content={product?.short_description}
                    classNames={{
                      content:
                        "max-w-[300px] bg-[#484848] text-white p-5 rounded-lg",
                    }}
                  >
                  </Tooltip> */}
                  <p className="text-sm text-[#808080] mb-6 leading-relaxed truncate">
                    {product?.short_description?.slice(0, 100)}...
                  </p>
                </div>
                </CardBody>
              </Card>
            </div>
          ))}
        </div>

        {/* Pagination */}
        <div className="mt-16 bg-[#005F9E1A] border-1 border-[#005F9E1A] rounded-2xl p-5">
          <div className="flex flex-col md:flex-row items-center justify-center gap-[20px] max-w-[600px] mx-auto">
            {totalPages > 1 ? (
              <Button
                variant="ghost"
                className={`flex items-center gap-2 px-4 cursor-pointer rounded-lg py-2 ${
                  currentPage == 1
                    ? "bg-[#4848481A] text-[#48484880] cursor-not-allowed"
                    : "bg-[#484848] text-white"
                }`}
                onPress={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
              >
                <ChevronLeft className="w-4 h-4" />
                Previous
              </Button>
            ) : null}

            <div className="flex items-center gap-2">
              {pageNumbers?.map((page, index) => (
                <div key={index}>
                  {page === "..." ? (
                    <span className="text-gray-400 mx-3 text-lg">...</span>
                  ) : (
                    <Button
                      variant={currentPage === page ? "solid" : "ghost"}
                      className={`w-10 h-10 rounded-lg p-0 text-base cursor-pointer ${
                        currentPage === page
                          ? "bg-[#005F9E] text-white"
                          : "text-white bg-[#484848]"
                      }`}
                      onPress={() => setCurrentPage(page as number)}
                    >
                      {page}
                    </Button>
                  )}
                </div>
              ))}
            </div>
            {totalPages > 1 ? (
              <Button
                className={`flex items-center gap-2 rounded-lg px-4 py-2 cursor-pointer ${
                  currentPage == totalPages
                    ? "bg-[#4848481A] text-[#48484880] cursor-not-allowed"
                    : "bg-[#484848] text-white"
                }`}
                onPress={() =>
                  setCurrentPage((prev) => Math.min(totalPages, prev + 1))
                }
                disabled={currentPage === totalPages}
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </Button>
            ) : null}
            <div className="text-center text-base text-[#48484866]">
              Showing {startItem}-{endItem} of {totalItems} products
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
