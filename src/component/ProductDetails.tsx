"use client";
import { useState, useEffect } from "react";
import { ChevronRight } from "lucide-react";
import { Button, Input, Link } from "@heroui/react";
import type { Category, Product } from "../ulits/staticData";
import RelatedProducts from "./RelatedProducts";
import Documents from "./Documents";
import { toast } from "react-toastify";
import { StorageService } from "../ulits/storageService";
import { ApiService } from "../ulits/apiService";
import { OfflineImage } from "./OfflineImage";


interface ProductDetailPageProps {
  categoryId: string;
  productId: string;
}

export default function ProductDetailPage({
  categoryId,
  productId,
}: ProductDetailPageProps) {
  const [selectedImage, setSelectedImage] = useState(0);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [mounted, setMounted] = useState(false);
  const [updatedCategories, setUpdatedCategories] = useState<Category[]>([]);

  const [isEmailLoading, setIsEmailLoading] = useState(false);

  const validateEmail = (value: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!value) {
      setError("Email is required");
    } else if (!emailRegex.test(value)) {
      setError("Invalid email format");
    } else {
      setError("");
    }
    setEmail(value);
  };

  useEffect(() => {
    const loadData = async () => {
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

    window.scrollTo(0, 0);
    loadData();
  }, []);





  if (!mounted) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-lg">Loading...</div>
      </div>
    );
  }

  const categoryData = updatedCategories?.find(
    (category: Category) => category?.id == categoryId
  );
  const productDetailData = categoryData?.products?.find(
    (product: Product) => product?.id == productId
  );

  if (!categoryId || !productId) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">
            Product not found
          </h1>
          <Link href="/" className="text-blue-600 hover:text-blue-800">
            Return to Home
          </Link>
        </div>
      </div>
    );
  }

  const relatedProducts = categoryData?.products
    ?.filter((p: Product) => p?.id !== productId)
    ?.slice(0, 3);

  const handleSendDocuments = async () => {
    if (email && !error) {
      setIsEmailLoading(true);
      try {
        const result = await ApiService.sendDocuments(email, productId);
        
        if (result.success) {
          toast.success(result.message);
          setEmail("");
        } else {
          toast.error(result.message);
        }
      } catch (error) {
        console.error("Failed to send documents:", error);
        toast.error("Failed to send documents. Please try again.");
      } finally {
        setIsEmailLoading(false);
      }
    } else if (!email) {
      toast.error("Please enter your email address");
    } else if (error) {
      toast.error("Please enter a valid email address");
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 border-t-1 border-[#0000000D]">


      {/* Product Detail */}
      <div className="px-6 lg:px-[160px]">
        {/* Breadcrumb */}
        <div className="py-8">
          <div className="flex items-center md:text-lg">
            <Link href="/" className="text-[#48484859]">
              Home
            </Link>
            <ChevronRight className="w-4 h-4 mx-2" color="#48484859" />
            <Link href={`/${categoryId}`} className="text-[#48484859]">
              {categoryData?.name}
            </Link>
            <ChevronRight className="w-4 h-4 mx-2" color="#48484859" />
            <span className="text-[#005F9E] text-base font-medium">
              {productDetailData?.name}
            </span>
          </div>
        </div>

        {/* Product Detail */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          {/* Product Images */}
          <div className="space-y-4">
            {/* Gallery Images - Horizontal Scrollable for Mobile */}
            {productDetailData?.gallery_images && productDetailData.gallery_images.length > 0 && (
              <div className="lg:hidden">
                <div className="flex gap-3 overflow-x-auto pb-4 scrollbar-hide">
                  {productDetailData.gallery_images.map(
                    (image: string | { image: string }, index: number) => (
                      <button
                        key={index}
                        onClick={() => setSelectedImage(index)}
                        className={`flex-shrink-0 w-24 h-24 border rounded-lg overflow-hidden ${
                          selectedImage === index
                            ? "border-[#005F9E]"
                            : "border-gray-200"
                        }`}
                      >
                        <OfflineImage
                          src={typeof image === 'string' ? image : image?.image}
                          alt={`${productDetailData?.name || 'Product'} ${index + 1}`}
                          className="w-full h-full object-cover"
                          type="gallery"
                          fallbackSrc="/placeholder.svg"
                        />
                      </button>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Main Image Container */}
            <div className="relative">
              {/* Main Image */}
              <div className="bg-white w-full rounded-lg h-[500px] overflow-hidden">
                <OfflineImage
                  src={
                    productDetailData?.gallery_images && 
                    productDetailData.gallery_images.length > 0 && 
                    selectedImage < productDetailData.gallery_images.length
                      ? (typeof productDetailData.gallery_images[selectedImage] === 'string' 
                          ? productDetailData.gallery_images[selectedImage] as string
                          : (productDetailData.gallery_images[selectedImage] as { image: string })?.image)
                      : productDetailData?.image
                  }
                  alt={productDetailData?.name || 'Product Image'}
                  className="w-full h-full object-cover rounded-2xl"
                  type="product"
                  fallbackSrc="/product.png"
                />
              </div>

              {/* Desktop Thumbnail Images - Vertical Layout */}
              <div className="hidden lg:flex absolute left-0 top-0 flex-col gap-4 -ml-24">
                {productDetailData?.gallery_images?.map(
                  (image: string | { image: string }, index: number) => (
                    <button
                      key={index}
                      onClick={() => setSelectedImage(index)}
                      className={`w-20 h-20 border rounded-lg overflow-hidden ${
                        selectedImage === index
                          ? "border-[#005F9E]"
                          : "border-gray-200"
                      }`}
                    >
                      <OfflineImage
                        src={typeof image === 'string' ? image : image?.image}
                        alt={`${productDetailData?.name || 'Product'} ${index + 1}`}
                        className="w-full h-full object-cover"
                        type="gallery"
                        fallbackSrc="/placeholder.svg"
                      />
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          {/* Product Info */}
          <div className="space-y-8">
            <div>
              <h1 className="text-[28px] font-semibold text-[#484848] mb-3">
                {productDetailData?.name}
              </h1>
              <p className="text-lg font-medium text-[#005F9E] mb-3">
                SKU: {productDetailData?.sku}
              </p>
              <p className="text-[#808080] text-lg leading-relaxed">
                {productDetailData?.description}
              </p>
            </div>

            {/* Features */}

            {productDetailData?.features && (
              <div className="rounded-2xl">
                <h2 className="text-xl font-medium text-[#005F9E] mb-3">
                  Features
                </h2>
                <div>
                  <ul className="list-disc pl-5 space-y-1">
                    {productDetailData.features
                      .split(/:\r?\n|\r?\n|:/)
                      .map((feature: string, index: number) => (
                        <li key={index} className="text-[#484848] text-lg">
                          {feature.trim()}
                        </li>
                      ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Technical Specifications */}
            {productDetailData?.technical_specs && (
              <div
                style={{ boxShadow: "0px 2px 20px 0px #0000000D" }}
                className="p-5 rounded-2xl"
              >
                <h2 className="text-xl font-medium text-[#005F9E] mb-3">
                  Technical Specifications
                </h2>
                <div className="space-y-3">
                  {Object.entries(productDetailData.technical_specs).map(
                    ([key, value]) => (
                      <div
                        key={key}
                        className="flex justify-between py-2 border-b border-[#4848481A] last:border-none"
                      >
                        <span className="font-medium text-[#484848] text-lg capitalize">
                          {key.replace(/([A-Z])/g, " $1").trim()}:
                        </span>
                        <span className="text-[#48484880] text-lg font-medium">
                          {String(value)}
                        </span>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Documentation & Resources */}
            {productDetailData && <Documents productDetailData={productDetailData} />}
          </div>
        </div>
        <h2 className="text-[28px] font-semibold text-[#484848] mb-3">
          Product List
        </h2>
        <p className="text-xl font-medium mb-1 text-[#005F9E]">
          SKU # - Product List
        </p>
        {productDetailData?.skus?.map(
          (sku: { code: string; title: string; id: string }) => {
            return (
              <p className="text-lg text-[#484848] mb-2" key={sku?.id}>
                {sku?.code}-{sku?.title}
              </p>
            );
          }
        )}
        {/* Related Products */}
        {relatedProducts && relatedProducts.length > 0 && (
          <RelatedProducts
            categoryId={categoryId}
            relatedProducts={relatedProducts}
          />
        )}

        {/* Email Documentation Section */}
        <div className="mt-20 mb-8 bg-[#005F9E0D] rounded-[20px] p-11 text-center">
          <div className="max-w-2xl mx-auto">
            <div className="flex gap-3 justify-center items-center mb-3">
              <img src="/email.png" alt="email" className="w-[26px] h-[21px]" />
              <h2 className="text-2xl font-semibold text-[#484848]">
                Get Product Documentation
              </h2>
            </div>
            <p className="text-[#48484880] text-lg mb-6">
              Enter your email address to receive the complete datasheet and
              technical documentation for this product.
            </p>
            <div className="flex flex-col md:flex-row gap-4 justify-center">
              <div className="flex max-w-[289px] w-full flex-col gap-2 items-center">
                <Input
                  type="email"
                  placeholder="Enter your email address"
                  value={email}
                  onChange={(e) => validateEmail(e.target.value)}
                  disabled={isEmailLoading}
                  className="flex-1"
                  classNames={{
                    inputWrapper:
                      `max-w-[289px] w-full bg-white border-none rounded-lg text-center h-12 placeholder:text-center !outline-none pt-2 ${
                        isEmailLoading ? 'opacity-50 cursor-not-allowed' : ''
                      }`,
                  }}
                  isInvalid={!!error} // If your UI lib supports this
                />
                {error && <p className="text-red-500 text-sm">{error}</p>}
              </div>
              <Button
                onPress={handleSendDocuments}
                disabled={isEmailLoading}
                className={`max-w-[192px] w-full text-white h-12 rounded-lg flex gap-2 cursor-pointer ${
                  isEmailLoading 
                    ? 'bg-gray-400 cursor-not-allowed' 
                    : 'bg-[#005F9E] hover:bg-[#004a7a]'
                }`}
              >
                {isEmailLoading ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    Sending...
                  </>
                ) : (
                  <>
                    <img src="/send.png" alt="send" width={18} height={18} />
                    Send Documents
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
