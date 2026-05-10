import type { Product } from "../ulits/staticData";
import { Button, Card, CardBody, Link } from "@heroui/react";
import { ArrowRight, ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { OfflineImage } from "./OfflineImage";
import { useEffect } from "react";
import { ImageService } from "../ulits/imageService";

const RelatedProducts = ({
  relatedProducts,
  categoryId,
}: {
  relatedProducts: Product[];
  categoryId: string;
}) => {
  const navigate = useNavigate();

  // Proactively cache all related product images
  useEffect(() => {
    const cacheRelatedProductImages = async () => {
      if (!relatedProducts || relatedProducts.length === 0) return;

      try {
    
        const imageService = ImageService.getInstance();
        
        // Cache images for all related products
        for (const product of relatedProducts) {
          if (product.image) {
            try {
              await imageService.getImageUrl(product.image, 'product');
    
            } catch (error) {
              console.error(`❌ Failed to cache related product image for ${product.name}:`, error);
            }
          }
        }
        

      } catch (error) {
        console.error('❌ Failed to cache related product images:', error);
      }
    };

    cacheRelatedProductImages();
  }, [relatedProducts]);

  return (
    relatedProducts.length > 0 && (
      <div className="mt-20">
        <div className="flex items-center justify-between mb-8">
          <h2 className="text-[28px] font-semibold text-[#484848]">
            You might also like
          </h2>
          <Link
            href={`/${categoryId}`}
            className="flex items-center gap-2 text-[#005F9E]"
          >
            All Products
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {relatedProducts.map((product: Product) => (
            <div  key={product.id}   onClick={() => {
              window.scrollTo(0, 0);
              navigate(`/${categoryId}/${product.id}`);
            }}
            >
            <Card
             
              className="bg-white p-0 rounded-2xl"
              style={{ boxShadow: "0px 2px 20px 0px #00000014" }}
            >
              <CardBody className="p-0 cursor-pointer group">
                {/* Image with Hover Button Overlay */}
                <div className="relative bg-gray-50 flex justify-center items-center rounded-b-2xl w-full overflow-hidden">
                  <OfflineImage
                    src={product.image}
                    alt={product.name}
                    className="object-contain max-w-full max-h-full transition-transform duration-300 group-hover:scale-105"
                    type="product"
                    fallbackSrc="/placeholder.svg"
                  />
                  <div className="absolute inset-0 w-full flex items-end justify-center bottom-0 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer duration-300">
                    <Button
                      onPress={() => {
                        window.scrollTo(0, 0);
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
                      onClick={() => {
                        window.scrollTo(0, 0);
                        navigate(`/${categoryId}/${product.id}`);
                      }}
                    >
                      {product.name}
                    </h3>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-2 p-1 text-gray-400 hover:text-gray-600 flex-shrink-0 cursor-pointer"
                      onPress={() => {
                        window.scrollTo(0, 0);
                        navigate(`/${categoryId}/${product.id}`);
                      }}
                    >
                      <ExternalLink className="w-5 h-5" />
                    </Button>
                  </div>

                  <p className="text-base text-[#005F9E] mb-2">
                    SKU: {product.sku}
                  </p>
                  <p className="text-sm text-[#808080] mb-6 leading-relaxed">
                    {product.short_description?.slice(0, 100)}...
                  </p>
                </div>
                </CardBody>
              </Card>
            </div>
          ))}
        </div>
      </div>
    )
  );
};

export default RelatedProducts;
