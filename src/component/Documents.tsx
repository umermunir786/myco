import type { Product } from "../ulits/staticData";
import { toast } from "react-toastify";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { PDFService } from "../ulits/pdfService";
import PDFViewer from "./PDFViewer";

const Documents = ({ productDetailData }: { productDetailData: Product }) => {
  const [pdfViewerState, setPdfViewerState] = useState<{
    isOpen: boolean;
    pdfUrl: string;
    documentName: string;
  }>({
    isOpen: false,
    pdfUrl: "",
    documentName: ""
  });

  // Email functionality removed

  // Enhanced PDF opening function - directly opens in React-PDF viewer
  const handleOpenPDF = async (pdfUrl: string, documentName: string) => {
    try {
      console.log(`🔍 Opening PDF in app: ${documentName} from ${pdfUrl.substring(0, 50)}...`);
      
      const pdfService = PDFService.getInstance();
      const result = await pdfService.openPDFInApp(pdfUrl, documentName);
      
      if (result.success) {
        // Always open in React-PDF viewer
        setPdfViewerState({
          isOpen: true,
          pdfUrl,
          documentName
        });
        
        console.log(`✅ PDF opened in React-PDF viewer: ${documentName}`);
      } else {
        console.error(`❌ PDF opening failed: ${result.message}`);
        toast.error(result.message);
      }
      
    } catch (error) {
      console.error(`❌ Error opening PDF ${documentName}:`, error);
      toast.error(`Failed to open ${documentName}. Please try again.`);
    }
  };

  // Close PDF viewer
  const handleClosePDFViewer = () => {
    setPdfViewerState({
      isOpen: false,
      pdfUrl: "",
      documentName: ""
    });
  };



  return (
    <div
      style={{ boxShadow: "0px 2px 20px 0px #0000000D" }}
      className="p-5 rounded-2xl"
    >
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold text-[#005F9E]">
          Documentation & Resources
        </h2>

      </div>
      
      {/* Email Input Section removed */}

      <div className="space-y-3">
        {/* Technical Datasheet */}
        {productDetailData?.datasheet_pdf && (
          <div 
            onClick={() => handleOpenPDF(productDetailData.datasheet_pdf!, "Technical Datasheet")}
            className="flex items-center justify-between p-4 bg-white rounded-lg text-[#484848] border border-[#48484826] cursor-pointer hover:bg-gray-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <img
                src="/technical.png"
                alt="technical"
                width={32}
                height={32}
              />
              <div>
                <p className="font-medium text-lg">Technical Datasheet</p>
                <p className="text-sm text-gray-600">
                  Complete specifications and technical details
                </p>
              </div>
            </div>
            <ExternalLink className="w-5 h-5 text-gray-400" />
          </div>
        )}

        {/* Instructions for Use (IFU) */}
        {productDetailData?.instruction_pdf && (
          <div 
            onClick={() => handleOpenPDF(productDetailData.instruction_pdf!, "Instructions for Use")}
            className="flex items-center justify-between p-4 bg-white rounded-lg text-[#484848] border border-[#48484826] cursor-pointer hover:bg-gray-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <img
                src="/manual.png"
                alt="IFU"
                width={32}
                height={32}
              />
              <div>
                <p className="font-medium text-lg">Instructions for Use (IFU)</p>
                <p className="text-sm text-gray-600">
                  Step-by-step guidance and safety information
                </p>
              </div>
            </div>
            <ExternalLink className="w-5 h-5 text-gray-400" />
          </div>
        )}

        {/* Product Brochure */}
        {productDetailData?.product_Brochure && (
          <div 
            onClick={() => handleOpenPDF(productDetailData.product_Brochure!, "Product Brochure")}
            className="flex items-center justify-between p-4 bg-white rounded-lg text-[#484848] border border-[#48484826] cursor-pointer hover:bg-gray-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <img
                src="/technical.png"
                alt="brochure"
                width={32}
                height={32}
              />
              <div>
                <p className="font-medium text-lg">Product Brochure</p>
                <p className="text-sm text-gray-600">
                  Overview of features and benefits
                </p>
              </div>
            </div>
            <ExternalLink className="w-5 h-5 text-gray-400" />
          </div>
        )}

        {/* Cross Reference Document */}
        {productDetailData?.cross_reference_doc && (
          <div 
            onClick={() => handleOpenPDF(productDetailData.cross_reference_doc!, "Cross Reference")}
            className="flex items-center justify-between p-4 bg-white rounded-lg text-[#484848] border border-[#48484826] cursor-pointer hover:bg-gray-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <img
                src="/technical.png"
                alt="cross-reference"
                width={32}
                height={32}
              />
              <div>
                <p className="font-medium text-lg">Cross Reference Doc</p>
                <p className="text-sm text-gray-600">
                  Compare with other market equivalents
                </p>
              </div>
            </div>
            <ExternalLink className="w-5 h-5 text-gray-400" />
          </div>
        )}

        {/* Instruction Video Row */}
        {productDetailData?.instruction_video_url && (
          <div
            onClick={async () => {
              try {
                const { Browser } = await import('@capacitor/browser');
                await Browser.open({ url: productDetailData.instruction_video_url!, windowName: '_blank' });
              } catch {
                window.open(productDetailData.instruction_video_url, '_blank');
              }
            }}
            className="flex items-center justify-between p-4 bg-white rounded-lg text-[#484848] border border-[#48484826] cursor-pointer hover:bg-gray-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <img
                src="/video.png"
                alt="video"
                width={32}
                height={32}
              />
              <div>
                <p className="font-medium text-lg">Instruction Video</p>
                <p className="text-sm text-gray-600">Watch the product instruction video</p>
              </div>
            </div>
            <ExternalLink className="w-5 h-5 text-gray-400" />
          </div>
        )}
      </div>

      {/* PDF Viewer Modal */}
      <PDFViewer
        pdfUrl={pdfViewerState.pdfUrl}
        documentName={pdfViewerState.documentName}
        isOpen={pdfViewerState.isOpen}
        onClose={handleClosePDFViewer}
      />
    </div>
  );
};

export default Documents;
